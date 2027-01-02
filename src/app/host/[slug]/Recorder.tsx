"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRoomContext } from "@livekit/components-react";
import { Track, type Room } from "livekit-client";
import { api } from "@/lib/client";
import type { WebinarConfig } from "@/lib/config";

/**
 * 直播录影：录下学员看到的画面（投影片 / 分享屏幕 + 老师镜头小窗 + 老师声音），
 * 一边录一边分段上传到 Google Drive。
 */

const W = 1280;
const H = 720;
const FPS = 30;
const SLICE_MS = 4000; // 每 4 秒产生一段
const PART_MS = 30 * 60 * 1000; // 每 30 分钟存成一个档（电脑当机也只损失最后一段）
const UNIT = 256 * 1024;
const MAX = 16 * UNIT; // 一次最多送 4MB

type Rec = { id: string; name: string; status: "recording" | "done" | "failed"; bytes: number; link: string | null; started_at: string; day: string | null };
type Status = { configured: boolean; connected: boolean; email: string | null; recordings: Rec[]; folder: string };

function pickMime() {
  const list = [
    "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return list.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

const mb = (n: number) => (n / 1024 / 1024 >= 1000 ? `${(n / 1024 / 1024 / 1024).toFixed(2)} GB` : `${Math.round(n / 1024 / 1024)} MB`);
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? h + ":" : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
};
function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
}

/* ---------------- 分段上传（按顺序、会重试、从 Drive 收到的位置续传） ---------------- */
class Uploader {
  private parts: Blob[] = [];
  private queued = 0; // 还没确认的 byte
  private acked = 0; // Drive 已确认的 byte
  private final = false;
  private running = false;
  private done = false;
  failures = 0;
  link: string | null = null;
  constructor(
    readonly id: string,
    private hostKey: string,
    private onChange: () => void
  ) {}
  get uploaded() {
    return this.acked;
  }
  get pending() {
    return this.queued;
  }
  push(b: Blob) {
    if (!b.size) return;
    this.parts.push(b);
    this.queued += b.size;
    this.kick();
  }
  finish() {
    this.final = true;
    this.kick();
    return new Promise<string | null>((resolve, reject) => {
      const t = setInterval(() => {
        if (this.done) {
          clearInterval(t);
          resolve(this.link);
        } else if (this.failures > 40) {
          clearInterval(t);
          reject(new Error("上传一直失败"));
        }
      }, 300);
    });
  }
  private async kick() {
    if (this.running || this.done) return;
    this.running = true;
    try {
      for (;;) {
        const all = new Blob(this.parts);
        let size = Math.min(all.size, MAX);
        const last = this.final && all.size <= MAX;
        if (!last) size -= size % UNIT;
        if (size <= 0 && !last) break; // 等资料凑够 256KB
        const body = all.slice(0, size);
        try {
          const r = await fetch(`/api/host/recording/chunk?id=${this.id}&offset=${this.acked}${last ? "&final=1" : ""}`, {
            method: "POST",
            headers: { "x-host-key": this.hostKey, "content-type": "application/octet-stream" },
            body,
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || r.status);
          const got = Math.max(0, Math.min(all.size, j.received - this.acked));
          this.acked += got;
          this.parts = got ? [all.slice(got)] : [all];
          this.queued = all.size - got;
          this.failures = 0;
          if (j.done) {
            this.done = true;
            this.link = j.link ?? null;
            this.onChange();
            break;
          }
        } catch (e) {
          this.failures++;
          console.warn("录影上传重试", this.failures, e);
          this.onChange();
          await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * this.failures)));
        }
        this.onChange();
      }
    } finally {
      this.running = false;
    }
    if (!this.done && this.final) setTimeout(() => this.kick(), 50);
  }
}

/* ---------------- 把画面合成到 canvas ---------------- */
class Compositor {
  canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private cam = document.createElement("video");
  private scr = document.createElement("video");
  private camTrack: MediaStreamTrack | null = null;
  private scrTrack: MediaStreamTrack | null = null;
  private slide: HTMLImageElement | null = null;
  private slideUrl: string | null = null;
  private worker: Worker;
  private audio: AudioContext;
  private dest: MediaStreamAudioDestinationNode;
  private micTrack: MediaStreamTrack | null = null;
  private micNode: MediaStreamAudioSourceNode | null = null;
  private scrAudioTrack: MediaStreamTrack | null = null;
  private scrAudioNode: MediaStreamAudioSourceNode | null = null;
  constructor(
    private room: Room,
    private brand: string
  ) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext("2d")!;
    for (const v of [this.cam, this.scr]) {
      v.muted = true;
      v.playsInline = true;
    }
    this.audio = new AudioContext();
    this.dest = this.audio.createMediaStreamDestination();
    // 一定要有声音轨（老师还没开麦也一样），录出来的档才正常
    const silent = this.audio.createConstantSource();
    const g = this.audio.createGain();
    g.gain.value = 0;
    silent.connect(g).connect(this.dest);
    silent.start();
    // 用 Worker 计时：老师切到别的分页也会继续画
    const src = `let t=setInterval(()=>postMessage(0),${Math.round(1000 / FPS)});onmessage=()=>clearInterval(t)`;
    this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    this.worker.onmessage = () => this.draw();
  }
  setSlide(url: string | null) {
    if (url === this.slideUrl) return;
    this.slideUrl = url;
    if (!url) {
      this.slide = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (this.slideUrl === url) this.slide = img;
    };
    img.src = url;
  }
  stream() {
    const v = this.canvas.captureStream(FPS).getVideoTracks()[0];
    return new MediaStream([v, ...this.dest.stream.getAudioTracks()]);
  }
  private sync() {
    const lp = this.room.localParticipant;
    const pub = (s: Track.Source) => {
      const p = lp.getTrackPublication(s);
      return p && !p.isMuted && p.track ? p.track.mediaStreamTrack : null;
    };
    const cam = pub(Track.Source.Camera);
    if (cam !== this.camTrack) {
      this.camTrack = cam;
      this.cam.srcObject = cam ? new MediaStream([cam]) : null;
      if (cam) this.cam.play().catch(() => {});
    }
    const scr = pub(Track.Source.ScreenShare);
    if (scr !== this.scrTrack) {
      this.scrTrack = scr;
      this.scr.srcObject = scr ? new MediaStream([scr]) : null;
      if (scr) this.scr.play().catch(() => {});
    }
    const mic = pub(Track.Source.Microphone);
    if (mic !== this.micTrack) {
      this.micNode?.disconnect();
      this.micNode = null;
      this.micTrack = mic;
      if (mic) {
        this.micNode = this.audio.createMediaStreamSource(new MediaStream([mic]));
        this.micNode.connect(this.dest);
      }
    }
    const sa = pub(Track.Source.ScreenShareAudio);
    if (sa !== this.scrAudioTrack) {
      this.scrAudioNode?.disconnect();
      this.scrAudioNode = null;
      this.scrAudioTrack = sa;
      if (sa) {
        this.scrAudioNode = this.audio.createMediaStreamSource(new MediaStream([sa]));
        this.scrAudioNode.connect(this.dest);
      }
    }
  }
  private fit(src: CanvasImageSource, sw: number, sh: number, x: number, y: number, w: number, h: number, cover = false) {
    if (!sw || !sh) return;
    const s = cover ? Math.max(w / sw, h / sh) : Math.min(w / sw, h / sh);
    const dw = sw * s;
    const dh = sh * s;
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(x, y, w, h);
    this.ctx.clip();
    this.ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    this.ctx.restore();
  }
  private draw() {
    this.sync();
    const c = this.ctx;
    c.fillStyle = "#000";
    c.fillRect(0, 0, W, H);
    const camOn = !!this.camTrack && this.cam.videoWidth > 0;
    const scrOn = !!this.scrTrack && this.scr.videoWidth > 0;
    // 跟学员画面一样：投影片 / 分享屏幕在左，老师镜头在右边独立一栏（不挡课件）
    const main = this.slideUrl && this.slide ? this.slide : scrOn ? this.scr : null;
    if (main) {
      const mw = main === this.slide ? this.slide!.naturalWidth : this.scr.videoWidth;
      const mh = main === this.slide ? this.slide!.naturalHeight : this.scr.videoHeight;
      const side = camOn ? Math.min(240, Math.round(W * 0.17)) : 0;
      this.fit(main, mw, mh, 0, 0, W - side, H);
      if (camOn) {
        const ch = Math.round((side * 9) / 16);
        this.fit(this.cam, this.cam.videoWidth, this.cam.videoHeight, W - side, Math.round((H - ch) / 2), side, ch);
      }
    } else if (camOn) {
      this.fit(this.cam, this.cam.videoWidth, this.cam.videoHeight, 0, 0, W, H);
    } else {
      c.fillStyle = "#3b1366";
      c.fillRect(0, 0, W, H);
      c.fillStyle = "#fff";
      c.font = "bold 44px sans-serif";
      c.textAlign = "center";
      c.fillText(this.brand, W / 2, H / 2);
    }
  }
  close() {
    this.worker.postMessage(0);
    this.worker.terminate();
    this.micNode?.disconnect();
    this.scrAudioNode?.disconnect();
    this.audio.close().catch(() => {});
    this.cam.srcObject = null;
    this.scr.srcObject = null;
  }
}

/* ---------------- 按钮 + 状态 ---------------- */
export function RecordButton({
  w,
  hostKey,
  day,
  dayLabel,
  slideSrc,
}: {
  w: WebinarConfig;
  hostKey: string;
  day: string;
  dayLabel: string;
  slideSrc: string | null;
}) {
  const room = useRoomContext();
  const [st, setSt] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "saving">("idle");
  const [err, setErr] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [prog, setProg] = useState({ uploaded: 0, pending: 0, failures: 0 });
  const [lastLink, setLastLink] = useState<string | null>(null);
  const comp = useRef<Compositor | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const up = useRef<Uploader | null>(null);
  const totals = useRef(0); // 之前几段已上传
  const part = useRef(1);
  const partTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopping = useRef(false);
  const titleBase = useRef("");

  const load = useCallback(async () => {
    try {
      setSt(await api<Status>(`/api/host/recording?slug=${w.slug}`, undefined, hostKey));
    } catch {}
  }, [w.slug, hostKey]);
  useEffect(() => {
    load();
    const p = new URLSearchParams(location.search);
    if (p.get("drive")) {
      setOpen(true);
      if (p.get("drive") === "error") setErr("连接失败：" + (p.get("msg") || ""));
      history.replaceState(null, "", location.pathname);
    }
  }, [load]);

  useEffect(() => comp.current?.setSlide(slideSrc), [slideSrc]);
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(t);
      window.removeEventListener("beforeunload", warn);
    };
  }, [phase]);

  async function startPart(mime: string) {
    const title = `${titleBase.current}${part.current > 1 ? ` · 第${part.current}段` : ""}`;
    const r = await api<{ recording: Rec }>("/api/host/recording", { slug: w.slug, action: "start", day, title, mime }, hostKey);
    const u: Uploader = new Uploader(r.recording.id, hostKey, () =>
      setProg({ uploaded: totals.current + u.uploaded, pending: u.pending, failures: u.failures })
    );
    up.current = u;
    const mr = new MediaRecorder(comp.current!.stream(), {
      mimeType: mime || undefined,
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 128_000,
    });
    mr.ondataavailable = (e) => u.push(e.data);
    rec.current = mr;
    mr.start(SLICE_MS);
    // 每 30 分钟换一个档
    let partMs = PART_MS;
    try {
      partMs = Number(localStorage.getItem("bais-rec-part-ms")) || PART_MS; // 测试用：缩短换档时间
    } catch {}
    partTimer.current = setTimeout(() => rotate(mime), partMs);
  }

  async function closePart() {
    if (partTimer.current) clearTimeout(partTimer.current);
    const mr = rec.current;
    const u = up.current;
    if (mr && mr.state !== "inactive") {
      await new Promise<void>((res) => {
        mr.addEventListener("stop", () => res(), { once: true });
        mr.stop();
      });
    }
    if (!u) return null;
    const link = await u.finish();
    totals.current += u.uploaded;
    return link;
  }

  async function rotate(mime: string) {
    if (stopping.current) return;
    const u = up.current;
    closePart().then((link) => link && setLastLink(link)).catch(() => u && api("/api/host/recording", { slug: w.slug, action: "fail", id: u.id }, hostKey));
    part.current += 1;
    startPart(mime).catch((e) => setErr("换档失败：" + (e as Error).message));
  }

  async function start() {
    setErr("");
    if (!st?.connected) {
      setOpen(true);
      return;
    }
    const mime = pickMime();
    if (typeof MediaRecorder === "undefined") {
      setErr("这个浏览器不能录影，请用电脑版 Chrome");
      return;
    }
    setPhase("starting");
    try {
      stopping.current = false;
      part.current = 1;
      totals.current = 0;
      setProg({ uploaded: 0, pending: 0, failures: 0 });
      titleBase.current = `${dayLabel} · ${stamp()}`;
      comp.current = new Compositor(room, w.cohort);
      comp.current.setSlide(slideSrc);
      await startPart(mime);
      setStartedAt(Date.now());
      setNow(Date.now());
      setPhase("recording");
    } catch (e) {
      comp.current?.close();
      comp.current = null;
      setPhase("idle");
      setErr("开始录影失败：" + (e as Error).message);
    }
  }

  async function stop() {
    stopping.current = true;
    setPhase("saving");
    try {
      const link = await closePart();
      setLastLink(link);
    } catch (e) {
      setErr("最后一段上传失败：" + (e as Error).message);
      if (up.current) api("/api/host/recording", { slug: w.slug, action: "fail", id: up.current.id }, hostKey).catch(() => {});
    } finally {
      comp.current?.close();
      comp.current = null;
      rec.current = null;
      setPhase("idle");
      setOpen(true);
      load();
    }
  }

  async function connect() {
    setErr("");
    try {
      const r = await api<{ url: string }>("/api/host/recording", { slug: w.slug, action: "connect-url" }, hostKey);
      location.href = r.url;
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const uploaded = prog.uploaded;
  const lagging = prog.pending > 24 * 1024 * 1024 || prog.failures > 2;

  return (
    <>
      {phase === "recording" || phase === "saving" ? (
        <button
          onClick={phase === "recording" ? stop : undefined}
          aria-label="停止录影"
          className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-3 py-2 text-sm font-bold text-white shadow active:scale-95"
        >
          <span className="live-dot h-2.5 w-2.5 rounded-full bg-white" />
          {phase === "saving" ? (
            "存到 Drive…"
          ) : (
            <>
              ⏹<span className="hidden sm:inline"> 停止录影</span> {clock(now - startedAt)}
            </>
          )}
          <span className="hidden text-[11px] font-semibold opacity-80 sm:inline">已上传 {mb(uploaded)}</span>
        </button>
      ) : (
        <button
          onClick={start}
          disabled={phase === "starting"}
          className="shrink-0 whitespace-nowrap rounded-xl bg-white/10 px-3 py-2 text-sm font-bold text-white/90 hover:bg-white/20 disabled:opacity-50"
        >
          <span className="text-red-400">⏺</span> {phase === "starting" ? "准备中…" : "录影"}
        </button>
      )}
      <button onClick={() => setOpen(true)} className="rounded-xl bg-white/10 px-2.5 py-2 text-sm text-white/80 hover:bg-white/20" aria-label="录影记录">
        🎥
      </button>
      {phase === "recording" && lagging && (
        <span className="fixed bottom-4 left-1/2 z-40 w-max max-w-[92vw] -translate-x-1/2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-bold text-ink shadow-lg">
          ⚠️ 网络慢，录影上传追赶中，请不要关掉这个分页
        </span>
      )}
      {err && !open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-4 left-1/2 z-40 w-max max-w-[92vw] -translate-x-1/2 rounded-xl bg-red-600 px-3 py-2 text-left text-sm font-bold text-white shadow-lg"
        >
          ⚠️ {err}
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 pt-16" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="pop-in max-h-[80dvh] w-full max-w-[460px] overflow-y-auto rounded-2xl bg-white p-4 text-slate-900 shadow-2xl">
            <div className="flex items-start gap-2">
              <p className="flex-1 font-bold">🎥 直播录影 → Google Drive</p>
              <button onClick={() => setOpen(false)} aria-label="关闭" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-xs text-slate-500">
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              录下学员看到的画面（投影片 / 分享屏幕 + 老师镜头 + 老师声音），边录边上传。每一场 webinar 会在「webina record」里有自己的文件夹。录影时请不要关掉这个分页。
            </p>
            {err && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
            {lastLink && (
              <a href={lastLink} target="_blank" rel="noreferrer" className="mt-3 block rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
                ✅ 录影已存好 · 打开看 →
              </a>
            )}

            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
              {!st ? (
                <p className="text-slate-400">读取中…</p>
              ) : st.connected ? (
                <div className="flex items-center gap-2">
                  <span className="flex-1">
                    ✅ 已连接 Google Drive{st.email ? `（${st.email}）` : ""}
                  </span>
                  <a href={st.folder} target="_blank" rel="noreferrer" className="text-xs font-bold text-brand underline">
                    打开文件夹
                  </a>
                </div>
              ) : st.configured ? (
                <div>
                  <p>还没连接 Google Drive。用「webina record」文件夹的拥有者帐号（Joe）连接一次就好，之后任何一台电脑都能直接录。</p>
                  <button onClick={connect} className="mt-2 w-full rounded-xl bg-brand py-2.5 font-bold text-white">
                    连接 Google Drive
                  </button>
                </div>
              ) : (
                <p className="text-amber-700">系统还没设定 Google 连接（GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET），请找技术人员设定。</p>
              )}
            </div>

            <p className="mb-1 mt-4 text-xs font-bold text-slate-500">录影记录</p>
            {st?.recordings?.length ? (
              <ul className="space-y-1.5">
                {st.recordings.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{mb(r.bytes)}</span>
                    {r.status === "done" && r.link ? (
                      <a href={r.link} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-bold text-brand">
                        打开
                      </a>
                    ) : (
                      <span className={`shrink-0 text-xs font-bold ${r.status === "failed" ? "text-red-500" : "text-amber-600"}`}>
                        {r.status === "failed" ? "失败" : "录影中"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-400">还没有录影</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
