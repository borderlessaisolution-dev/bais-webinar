"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LiveKitRoom,
  useConnectionState,
  useDataChannel,
  useLocalParticipant,
  useRoomContext,
} from "@livekit/components-react";
import { BOT_NAMES, classroomSize, slideMessage, QuietRound, botMessage, isQuestion, roundKey } from "@/lib/qa";
import { ConnectionState, DisconnectReason, RoomEvent } from "livekit-client";
import { currentDayKey, scheduleStatus, slideUrl, type Content, type Deck, type WebinarConfig } from "@/lib/config";
import { NO_SLIDE, type Activity, type ChatMsg, type LiveState, type Order, type SessionAvail, type SlideState } from "@/lib/types";
import { api, dec, enc, fmtDate, fromLocalInput, money, toLocalInput, useNowMs } from "@/lib/client";
import { ICON_NAMES } from "@/components/icons";
import { RegistrationList } from "@/components/Registrations";
import {
  ChatInput,
  ChatList,
  FloaterLayer,
  Leaderboard,
  ResultBars,
  Stage,
  TILES,
  TimerRing,
  useFloaters,
  usePreload,
  useRemaining,
} from "@/components/live";

const KEY = "bais-host-key";

export default function Host({ w, c }: { w: WebinarConfig; c: Content }) {
  const [hostKey, setHostKey] = useState("");
  const [input, setInput] = useState("");
  const [conn, setConn] = useState<{ token: string; url: string } | null>(null);
  const [err, setErr] = useState("");

  const enter = useCallback(
    async (k: string) => {
      setErr("");
      try {
        const r = await api<{ token: string; url: string }>("/api/host/token", { slug: w.slug }, k);
        localStorage.setItem(KEY, k);
        setHostKey(k);
        setConn(r);
      } catch (e) {
        setErr((e as Error).message);
        localStorage.removeItem(KEY);
      }
    },
    [w.slug]
  );

  useEffect(() => {
    const k = localStorage.getItem(KEY);
    if (k) enter(k);
  }, [enter]);

  if (!conn)
    return (
      <main className="grid min-h-dvh place-items-center bg-ink p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enter(input);
          }}
          className="w-full max-w-sm rounded-2xl bg-white p-6"
        >
          <p className="text-xs font-semibold text-slate-400">BAIS Webinar</p>
          <h1 className="text-xl font-bold">老师控制台 · {c.eventName}</h1>
          <input
            type="password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Host key"
            className="mt-5 w-full rounded-xl border border-slate-200 px-3.5 py-3 outline-none focus:border-brand"
          />
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <button className="mt-4 w-full rounded-xl bg-brand py-3 font-bold text-white">进入</button>
        </form>
      </main>
    );

  return (
    <LiveKitRoom serverUrl={conn.url} token={conn.token} connect audio={false} video={false} className="min-h-dvh">
      <HostRoom w={w} c={c} hostKey={hostKey} />
    </LiveKitRoom>
  );
}

function HostRoom({ w, c, hostKey }: { w: WebinarConfig; c: Content; hostKey: string }) {
  const nowMs = useNowMs();
  const room = useRoomContext();
  const connState = useConnectionState();
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled, isScreenShareEnabled } = useLocalParticipant();
  const [state, setState] = useState<LiveState>({ kind: "idle", v: 0 });
  const [answered, setAnswered] = useState(0);
  const [hostCounts, setHostCounts] = useState<number[] | null>(null);
  const [acts, setActs] = useState<Activity[]>([]);
  const [tab, setTab] = useState<"live" | "bank" | "sales" | "regs" | "content">("live");
  const [offer, setOffer] = useState({ open: false, v: 0 });
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [count, setCount] = useState(0);
  const [includePractice, setIncludePractice] = useState(false);
  const [clearing, setClearing] = useState(false);
  async function clearPracticeCount() {
    setClearing(true);
    try {
      await api("/api/host/rehearsal", { slug: w.slug, clear: true }, hostKey);
      setIncludePractice(false);
    } catch {
      window.alert("清除未成功，请重试。");
    } finally { setClearing(false); }
  }
  const [mediaErr, setMediaErr] = useState("");
  const [kicked, setKicked] = useState(false);
  const floaters = useFloaters();
  const busy = useRef(false);
  const quiet = useRef(new QuietRound());
  const [offset, setOffset] = useState(0);
  const offsetRef = useRef(0);
  const nextBot = useRef(0);
  useEffect(() => {
    try {
      nextBot.current = Number(localStorage.getItem("qa-next-" + w.slug)) || 0;
    } catch {}
    const stop = () => quiet.current.stop();
    room.on(RoomEvent.Reconnecting, stop).on(RoomEvent.Disconnected, stop);
    return () => {
      stop();
      room.off(RoomEvent.Reconnecting, stop).off(RoomEvent.Disconnected, stop);
    };
  }, [room, w.slug]);

  // 今晚是哪一天（决定投影片 + 题目）
  const [day, setDay] = useState<string>(() => {
    const k = currentDayKey(c.days);
    return c.days.some((d) => d.key === k) ? k : c.days[0]?.key ?? "";
  });

  // 出过的题（存在这台电脑，重新整理也记得）
  const startedKey = `bais-started-${w.slug}`;
  const [started, setStarted] = useState<string[]>([]);
  useEffect(() => {
    try {
      setStarted(JSON.parse(localStorage.getItem(startedKey) || "[]"));
    } catch {}
  }, [startedKey]);
  const markStarted = (id: string) =>
    setStarted((cur) => {
      const n = cur.includes(id) ? cur : [...cur, id];
      try {
        localStorage.setItem(startedKey, JSON.stringify(n));
      } catch {}
      return n;
    });
  const clearStarted = () => {
    setStarted([]);
    try {
      localStorage.removeItem(startedKey);
    } catch {}
  };

  const loadActs = useCallback(async () => {
    const r = await api<{ activities: Activity[] }>(`/api/host/activities?slug=${w.slug}`, undefined, hostKey);
    setActs(r.activities);
  }, [w.slug, hostKey]);

  // ---- 广播（老师浏览器直接送 = 最快；服务器也会再送一次 = 保险） ----
  const stateCh = useDataChannel("state");
  const sendRef = useRef(stateCh.send);
  useEffect(() => {
    sendRef.current = stateCh.send;
  });
  const broadcast = useCallback(
    (s: LiveState) => sendRef.current(enc.encode(JSON.stringify(s)), { reliable: true, topic: "state" }).catch(() => {}),
    []
  );

  const offerCh = useDataChannel("offer");
  const offerSend = useRef(offerCh.send);
  useEffect(() => {
    offerSend.current = offerCh.send;
  });
  const toggleOffer = useCallback(
    async (open: boolean) => {
      const r = await api<{ offer: { open: boolean; v: number } }>("/api/host/offer", { slug: w.slug, open }, hostKey);
      setOffer(r.offer);
      offerSend.current(enc.encode(JSON.stringify(r.offer)), { reliable: true, topic: "offer" }).catch(() => {});
    },
    [w.slug, hostKey]
  );

  // ---- 投影片 ----
  const [slide, setSlide] = useState<SlideState>(NO_SLIDE);
  const slideRef = useRef(slide);
  const slideCh = useDataChannel("slide");
  const slideSend = useRef(slideCh.send);
  useEffect(() => {
    slideSend.current = slideCh.send;
  });
  const pendingSlide = useRef<SlideState | null>(null);
  const savedV = useRef(0);
  const slideQueue = useRef<Promise<void>>(Promise.resolve());
  const goSlide = useCallback(
    (deckKey: string | null, index: number) => {
      const d = w.decks.find((x) => x.key === deckKey) ?? null;
      const s: SlideState = { deck: d?.key ?? null, index: d ? Math.max(0, Math.min(d.count - 1, index)) : 0, v: Date.now() };
      const cur = slideRef.current;
      if (cur.deck === s.deck && cur.index === s.index) return;
      slideRef.current = s;
      setSlide(s);
      slideSend.current(enc.encode(JSON.stringify(s)), { reliable: true, topic: "slide" }).catch(() => {});
      // 存到服务器（连按很多下只存最后一张）
      pendingSlide.current = s;
      slideQueue.current = slideQueue.current.then(async () => {
        const p = pendingSlide.current;
        if (!p || p.v <= savedV.current) return;
        savedV.current = p.v;
        await api("/api/host/slide", { slug: w.slug, ...p }, hostKey).catch(() => {});
      });
    },
    [w.decks, w.slug, hostKey]
  );
  const deck = w.decks.find((d) => d.key === slide.deck) ?? null;
  const shownDeck = deck ?? w.decks.find((d) => d.key === day) ?? w.decks[0] ?? null;
  const slideSrc = deck ? slideUrl(deck, slide.index) : null;
  usePreload(shownDeck ? Array.from({ length: shownDeck.count }, (_, i) => slideUrl(shownDeck, i)) : []);
  const stepSlide = useCallback(
    (delta: number) => {
      const cur = slideRef.current;
      if (cur.deck) goSlide(cur.deck, cur.index + delta);
      else if (shownDeck) goSlide(shownDeck.key, 0);
    },
    [goSlide, shownDeck]
  );

  // 所有动作排队一个一个做，避免「刷新票数」和「开始下一题」互相盖掉
  const queue = useRef<Promise<void>>(Promise.resolve());
  const stateRef = useRef(state);
  const act = useCallback(
    (action: string, activityId?: string, expectedStart?: number) => {
      if (action !== "refresh") quiet.current.stop();
      if (action === "refresh" && busy.current) return queue.current;
      if (action !== "refresh") busy.current = true;
      const run = async () => {
        try {
          const r = await api<{ state: LiveState; answered: number; hostCounts?: number[]; now: number }>(
            "/api/host/state",
            { slug: w.slug, action, activityId, expectedStart },
            hostKey
          );
          if (action === "start" || !stateRef.current.v) {
            offsetRef.current = r.now - Date.now();
            setOffset(offsetRef.current);
          }
          if (action === "start" && w.slug === "lansidai" && room.state === ConnectionState.Connected) quiet.current.start(r.state);
          setAnswered(r.answered);
          if (action === "start") setHostCounts(null);
          if (r.hostCounts) setHostCounts(r.hostCounts);
          if (r.state.v !== stateRef.current.v) broadcast(r.state);
          stateRef.current = r.state;
          setState(r.state);
          if (action === "start" && activityId) markStarted(activityId);
          if (action === "reset") clearStarted();
        } catch (e) {
          console.error(e);
        } finally {
          if (action !== "refresh") busy.current = false;
        }
      };
      queue.current = queue.current.then(run);
      return queue.current;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [w.slug, hostKey, broadcast, room]
  );

  useEffect(() => {
    loadActs();
    act("refresh");
    api<{ rehearsal?: boolean; offer: { open: boolean; v: number }; slide?: SlideState }>(`/api/state?slug=${w.slug}`)
      .then((r) => {
        setIncludePractice(r.rehearsal === true);
        if (r.offer) setOffer(r.offer);
        if (r.slide && r.slide.v > slideRef.current.v) {
          slideRef.current = r.slide;
          setSlide(r.slide);
          if (r.slide.deck) setDay(r.slide.deck);
        }
      })
      .catch(() => {});
    const upd = () => setCount(Math.max(0, room.numParticipants - 1));
    upd();
    const t = setInterval(upd, 3000);
    const onDisc = (reason?: DisconnectReason) => {
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) setKicked(true);
    };
    room.on(RoomEvent.ParticipantConnected, upd).on(RoomEvent.ParticipantDisconnected, upd).on(RoomEvent.Disconnected, onDisc);
    return () => {
      clearInterval(t);
      room.off(RoomEvent.ParticipantConnected, upd).off(RoomEvent.ParticipantDisconnected, upd).off(RoomEvent.Disconnected, onDisc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 进行中：每 2 秒刷新票数；时间到自动截止 / 公布 ----
  const remaining = useRemaining(state, offset);
  const timing =
    (state.kind === "poll" && !state.closed) || (isQuestion(state) && (state.kind === "quiz" || w.slug === "lansidai"));
  const start = "startedAt" in state ? state.startedAt : null;
  const refreshCounts = timing && state.kind !== "open";
  useEffect(() => {
    if (!refreshCounts) return;
    const t = setInterval(() => act("refresh"), 2000);
    return () => clearInterval(t);
  }, [refreshCounts, act, start]);
  useEffect(() => {
    if (!timing || remaining > 0 || start === null) return;
    const delay = state.kind === "quiz" && w.slug !== "lansidai" ? 1500 : 0;
    let stopped = false;
    let t = setTimeout(finish, delay);
    async function finish() {
      const cur = stateRef.current;
      if (stopped || !("activity" in cur) || cur.startedAt !== start) return;
      if (busy.current) {
        t = setTimeout(finish, 500);
        return;
      }
      await act(cur.kind === "poll" ? "close" : "reveal", undefined, cur.startedAt);
      // Retry a failed request, but never carry a timeout into the next round.
      const latest = stateRef.current;
      if (
        !stopped &&
        "startedAt" in latest &&
        latest.startedAt === start &&
        (latest.kind === "poll" ? !latest.closed : latest.phase === "question")
      )
        t = setTimeout(finish, 1500);
    }
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [timing, remaining, start, state.kind, w.slug, act]);

  // ---- 聊天 / 表情 ----
  const pushMsg = (m: ChatMsg) => setMsgs((c) => [...c.slice(-200), m]);
  const chat = useDataChannel("chat", (m) => {
    try {
      const p = JSON.parse(dec.decode(m.payload));
      if (!m.from && p.bot) {
        const msg = slideMessage(p);
        if (msg && stateRef.current.kind === "idle" && slideRef.current.v === p.slideVersion) pushMsg(msg);
        return;
      }
      quiet.current.observe(m.from?.identity, p.text, p.round);
      pushMsg({ id: p.id, text: String(p.text).slice(0, 200), name: m.from?.name || "学员", ts: Date.now() });
    } catch {}
  });
  const react = useDataChannel("react", (m) => floaters.add(dec.decode(m.payload).slice(0, 4)));
  // A click reaches the host immediately, even if the answer API is still saving.
  useDataChannel("qa-intent", (m) => {
    quiet.current.observe(m.from?.identity, "choice", dec.decode(m.payload));
  });
  const key = isQuestion(state) ? roundKey(state) : "";
  const sendBot = useRef(chat.send);
  useEffect(() => {
    sendBot.current = chat.send;
  });
  useEffect(() => {
    if (!key || w.slug !== "lansidai") return;
    const watcher = quiet.current;
    return watcher.schedule(
      () => !busy.current && room.state === ConnectionState.Connected && watcher.canSend(stateRef.current, key, Date.now() + offsetRef.current),
      async () => {
        const { text } = await api<{ text: string | null }>("/api/host/state", { slug: w.slug, action: "assistant", key }, hostKey);
        return text;
      },
      async (text) => {
        const msg = botMessage(key, nextBot.current, text, Date.now());
        await sendBot.current(enc.encode(JSON.stringify({ ...msg, round: key })), { reliable: true, topic: "chat" });
        nextBot.current = (nextBot.current + 1) % BOT_NAMES.length;
        try {
          localStorage.setItem("qa-next-" + w.slug, String(nextBot.current));
        } catch {}
        setMsgs((c) => [...c.slice(-200), msg]);
      }
    );
  }, [key, room, w.slug, hostKey]);
  function sendChat(text: string) {
    const id = crypto.randomUUID();
    chat.send(enc.encode(JSON.stringify({ id, text })), { reliable: true, topic: "chat" }).catch(() => {});
    pushMsg({ id, text, name: "老师", host: true, ts: Date.now() });
  }
  function sendEmoji(e: string) {
    floaters.add(e);
    react.send(enc.encode(e), { reliable: false, topic: "react" }).catch(() => {});
  }

  async function toggle(kind: "cam" | "mic" | "screen") {
    setMediaErr("");
    try {
      if (kind === "cam") await localParticipant.setCameraEnabled(!isCameraEnabled);
      if (kind === "mic") await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      if (kind === "screen") await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, { audio: true });
    } catch (e) {
      setMediaErr("开不了：" + (e as Error).message);
    }
  }

  // ---- 今晚的题目 ----
  const dayActs = (() => {
    const list = acts.filter((a) => (a.day ?? "") === day);
    return list.length ? list : acts;
  })();
  const curId = "activity" in state ? state.activity.id : null;
  const nextAct = dayActs.find((a) => !started.includes(a.id) && a.id !== curId) ?? null;
  // 先预览（只有老师看得到），确认后才发给学员
  const [preview, setPreview] = useState<string | null>(null);
  const inQuestion =
    ((state.kind === "quiz" || state.kind === "open") && state.phase === "question") || (state.kind === "poll" && !state.closed);
  const sendPreview = (id: string) => {
    setPreview(null);
    act("start", id);
  };

  // ---- 键盘 / 翻页笔 ----
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const onKey = (e: KeyboardEvent) => {
    if (tab !== "live") return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === "ArrowRight" || k === "PageDown" || k === "ArrowDown") {
      e.preventDefault();
      stepSlide(1);
    } else if (k === "ArrowLeft" || k === "PageUp" || k === "ArrowUp") {
      e.preventDefault();
      stepSlide(-1);
    } else if (k === "q" || k === "Q") {
      if (inQuestion) return;
      if (preview) sendPreview(preview); // 第二次按 Q = 发给学员
      else if (nextAct) setPreview(nextAct.id); // 第一次按 Q = 预览
    } else if (k === "a" || k === "A") {
      if ((state.kind === "quiz" || state.kind === "open") && state.phase === "question") act("reveal");
      else if (state.kind === "poll" && !state.closed) act("close");
    } else if (k === "Escape") {
      if (preview) setPreview(null);
      else if (state.kind !== "idle") act("idle");
    }
  };
  useEffect(() => {
    keyRef.current = onKey;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const pill = (on: boolean) =>
    `rounded-xl px-3 py-2 text-sm font-bold transition active:scale-95 ${on ? "bg-emerald-500 text-white" : "bg-white/10 text-white/80 hover:bg-white/20"}`;
  const dayInfo = c.days.find((d) => d.key === day);

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100 lg:h-dvh">
      {/* 顶部 */}
      <header className="flex flex-col gap-2 bg-ink px-3 py-2 text-white lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-center gap-2 lg:flex-1">
          <p className="min-w-0 flex-1 truncate font-semibold">
            🎙 {w.cohort}
            {nowMs !== null && scheduleStatus(c.days, nowMs).phase === "live" && (
              <span className="ml-2 rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold">● 直播时间</span>
            )}
          </p>
          <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs tabular-nums"
            title={includePractice ? `在线学员 ${count} · 虚拟同学 ${BOT_NAMES.length}` : "在线学员"}>
            {includePractice ? "彩排 · 模拟 " + classroomSize(count + 1) : "👀 " + count}
          </span>
          {includePractice && (
            <button type="button" disabled={clearing} onClick={clearPracticeCount}
              className="shrink-0 rounded-lg bg-white/15 px-2.5 py-2 text-xs font-semibold hover:bg-white/25">
              清除假人数
            </button>
          )}
        </div>
        <nav className="-mx-3 flex gap-1 overflow-x-auto whitespace-nowrap px-3 text-sm font-semibold [scrollbar-width:none] lg:mx-0 lg:px-0">
          {(
            [
              ["live", "🎬", "直播", ""],
              ["bank", "📝", "题库", `（${acts.length}）`],
              ["sales", "💰", "报名", ""],
              ["regs", "👥", "名单", ""],
              ["content", "📄", "页面", ""],
            ] as const
          ).map(([k, icon, l, extra]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 ${tab === k ? "bg-white text-ink" : "text-white/70 hover:bg-white/10"}`}
            >
              <span className="hidden sm:inline">{icon} </span>
              {l}
              <span className="hidden sm:inline">{extra}</span>
            </button>
          ))}
          <GroupLink w={w} hostKey={hostKey} />
        </nav>
      </header>

      {(kicked || connState === ConnectionState.Disconnected) && (
        <div className="flex items-center gap-3 bg-red-600 px-4 py-2 text-sm font-semibold text-white">
          <span className="flex-1">
            ⚠️{" "}
            {kicked
              ? "你在另一个视窗 / 设备也打开了老师控制台，这里已经断线。只留一个控制台就好。"
              : "老师端断线了，学员看不到你的镜头。"}
          </span>
          <button onClick={() => location.reload()} className="rounded-lg bg-white px-3 py-1 text-red-700">
            重新连线
          </button>
        </div>
      )}
      {connState === ConnectionState.Reconnecting && (
        <div className="bg-amber-400 px-4 py-1.5 text-sm font-semibold text-ink">网络不稳，正在重新连线…</div>
      )}

      {tab === "live" ? (
        <div className="flex-1 lg:grid lg:min-h-0 lg:grid-cols-[1fr_400px]">
          {/* 左：学员看到的画面 + 投影片控制 */}
          <section className="flex min-h-0 flex-col gap-2 p-3">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-ink p-2">
              <button onClick={() => toggle("cam")} className={pill(isCameraEnabled)}>
                📷 摄像头 {isCameraEnabled ? "开" : "关"}
              </button>
              <button onClick={() => toggle("mic")} className={pill(isMicrophoneEnabled)}>
                🎤 麦克风 {isMicrophoneEnabled ? "开" : "关"}
              </button>
              <button onClick={() => toggle("screen")} className={pill(isScreenShareEnabled)}>
                🖥 {isScreenShareEnabled ? "分享屏幕中" : "分享屏幕"}
              </button>
              <span className="ml-auto pr-2 text-xs text-white/60">学员现在看到 👇</span>
            </div>
            {mediaErr && <p className="text-sm text-red-600">{mediaErr}</p>}

            <div className="mx-auto w-full max-w-[calc((100dvh-330px)*16/9)] min-w-[280px] overflow-hidden rounded-2xl">
              <Stage slide={slideSrc} waitingText="打开摄像头 / 放投影片，学员就会看到">
                <FloaterLayer items={floaters.items} />
                {state.kind !== "idle" && (
                  <span className="absolute left-2 top-2 rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-ink shadow">
                    ⚡ 学员手机上正在显示题目
                  </span>
                )}
              </Stage>
            </div>

            <SlideBar
              decks={w.decks}
              slide={slide}
              shownDeck={shownDeck}
              onPick={(k, i) => {
                goSlide(k, i);
                if (k) setDay(k);
              }}
              onStep={stepSlide}
            />
          </section>

          {/* 右：题目 + 报名 + 聊天 */}
          <section className="flex min-h-0 flex-col gap-3 p-3 lg:pl-0">
            <QuestionDesk
              state={state}
              remaining={remaining}
              answered={answered}
              hostCounts={hostCounts}
              acts={acts}
              dayActs={dayActs}
              started={started}
              nextAct={nextAct}
              act={act}
              viewers={count}
              dayLabel={dayInfo ? `${dayInfo.label} ${dayInfo.theme}` : ""}
              timedOpen={w.slug === "lansidai"}
              preview={preview}
              setPreview={setPreview}
              send={sendPreview}
            />
            <OfferToggle w={w} hostKey={hostKey} offer={offer} toggleOffer={toggleOffer} />
            <div className="flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-sm lg:min-h-0">
              <p className="border-b border-slate-100 px-3 py-2 text-sm font-semibold">💬 聊天室（{msgs.length}）</p>
              <div className="flex min-h-0 flex-1 flex-col">
                <ChatList msgs={msgs} />
              </div>
              <ChatInput onSend={sendChat} onEmoji={sendEmoji} />
            </div>
          </section>
        </div>
      ) : (
        <div className="flex-1 lg:overflow-y-auto">
          <div className="mx-auto max-w-3xl p-4">
            {tab === "sales" && <Sales w={w} hostKey={hostKey} offer={offer} toggleOffer={toggleOffer} />}
            {tab === "bank" && <ResetBox act={act} />}
            {tab === "bank" && (
              <Bank w={w} hostKey={hostKey} acts={acts} reload={loadActs} act={act} goCtrl={() => setTab("live")} days={c.days} />
            )}
            {tab === "regs" && <RegistrationList w={w} hostKey={hostKey} />}
            {tab === "content" && <ContentEditor w={w} hostKey={hostKey} />}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 投影片控制 ---------------- */
function SlideBar({
  decks,
  slide,
  shownDeck,
  onPick,
  onStep,
}: {
  decks: Deck[];
  slide: SlideState;
  shownDeck: Deck | null;
  onPick: (deck: string | null, index: number) => void;
  onStep: (delta: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>("[data-cur='1']")?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [slide.index, slide.deck]);
  if (!decks.length) return null;
  const on = !!slide.deck;
  const d = shownDeck;
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        {decks.map((x) => (
          <button
            key={x.key}
            onClick={() => onPick(x.key, slide.deck === x.key ? slide.index : 0)}
            className={`rounded-lg px-3 py-2 text-sm font-bold ${slide.deck === x.key ? "bg-brand text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
          >
            🖼 {x.label.split("·")[0].trim()}
          </button>
        ))}
        <button
          onClick={() => onPick(null, 0)}
          className={`rounded-lg px-3 py-2 text-sm font-bold ${!on ? "bg-ink text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
        >
          📷 只放镜头
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => onStep(-1)}
            disabled={!on || slide.index === 0}
            className="rounded-xl bg-slate-100 px-4 py-3 text-lg font-bold disabled:opacity-30"
            aria-label="上一张"
          >
            ◀
          </button>
          <span className="w-16 text-center text-sm font-bold tabular-nums text-slate-600">
            {on && d ? `${slide.index + 1} / ${d.count}` : "—"}
          </span>
          <button
            onClick={() => onStep(1)}
            disabled={on && !!d && slide.index >= d.count - 1}
            className="rounded-xl bg-brand px-6 py-3 text-lg font-extrabold text-white shadow transition active:scale-95 disabled:opacity-30"
          >
            {on ? "下一张 ▶" : "▶ 开始放投影片"}
          </button>
        </div>
      </div>
      {d && (
        <div ref={strip} className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {Array.from({ length: d.count }, (_, i) => {
            const cur = on && slide.deck === d.key && slide.index === i;
            return (
              <button
                key={i}
                data-cur={cur ? "1" : "0"}
                onClick={() => onPick(d.key, i)}
                className={`relative shrink-0 overflow-hidden rounded-md ring-2 transition ${cur ? "ring-brand" : "ring-transparent opacity-70 hover:opacity-100"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slideUrl(d, i)} alt="" className="h-14 w-[100px] object-cover" loading="lazy" />
                <span className="absolute bottom-0 left-0 rounded-tr bg-black/60 px-1 text-[10px] font-bold text-white">{i + 1}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">
        键盘 / 翻页笔：→ 下一张 · ← 上一张 · Q 看下一题（再按 Q 发给学员）· A 公布答案 · Esc 取消 / 收起
      </p>
    </div>
  );
}

/* ---------------- 题目控制：选题 → 预览（只有老师看到）→ 发给学员 → 公布 → 收起 ---------------- */
function QuestionDesk({
  state,
  remaining,
  answered,
  hostCounts,
  acts,
  dayActs,
  started,
  nextAct,
  act,
  viewers,
  dayLabel,
  timedOpen,
  preview,
  setPreview,
  send,
}: {
  state: LiveState;
  remaining: number;
  answered: number;
  hostCounts: number[] | null;
  acts: Activity[];
  dayActs: Activity[];
  started: string[];
  nextAct: Activity | null;
  act: (a: string, id?: string) => Promise<void>;
  viewers: number;
  dayLabel: string;
  timedOpen: boolean;
  preview: string | null;
  setPreview: (id: string | null) => void;
  send: (id: string) => void;
}) {
  const B = "rounded-xl px-4 py-3 font-bold transition active:scale-[0.98]";
  const curId = "activity" in state ? state.activity.id : null;
  const qNo = (id: string) => dayActs.findIndex((a) => a.id === id) + 1;
  const kind = (t: string) => (t === "quiz" ? "⚡ 抢答" : t === "open" ? "💬 讨论" : "📊 投票");
  const inQuestion =
    ((state.kind === "quiz" || state.kind === "open") && state.phase === "question") || (state.kind === "poll" && !state.closed);
  const pv = preview && !inQuestion ? acts.find((a) => a.id === preview) ?? null : null;
  const full = curId ? acts.find((x) => x.id === curId) : null;

  const answerBox = (a: Activity, shown?: boolean) =>
    a.explanation || (a.type === "quiz" && a.correct_index != null) ? (
      <div className="mt-2 rounded-lg bg-amber-50 p-2.5 text-sm">
        {a.type === "quiz" && a.correct_index != null && (
          <p className="font-bold text-amber-800">
            ✅ 答案：{TILES[a.correct_index]?.shape} {a.options[a.correct_index]}
          </p>
        )}
        {a.explanation && <p className="mt-1 whitespace-pre-line text-amber-900">{a.explanation}</p>}
        <p className="mt-1 text-[11px] text-amber-600">{shown ? "学员现在也看得到" : "只有你看得到"}</p>
      </div>
    ) : null;

  const nextBtn = nextAct ? (
    <button onClick={() => setPreview(nextAct.id)} className={`${B} w-full bg-brand text-lg text-white shadow`}>
      👀 看下一题 Q{qNo(nextAct.id)} <span className="text-xs opacity-70">(Q)</span>
    </button>
  ) : (
    <p className="rounded-xl bg-slate-50 py-3 text-center text-sm text-slate-500">今晚的题目都出完了 ✅</p>
  );

  let body: React.ReactNode;

  if (pv) {
    /* ① 预览：学员还看不到 */
    body = (
      <div className="pop-in">
        <p className="mb-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">👀 预览中 · 学员还看不到这一题</p>
        <p className="text-xs font-bold text-slate-400">
          Q{qNo(pv.id)} · {kind(pv.type)} · {pv.duration_sec} 秒
        </p>
        <h3 className="mt-1 text-lg font-bold leading-snug">{pv.question}</h3>
        {pv.options.length > 0 && (
          <div className="mt-2 grid gap-1.5">
            {pv.options.map((o, i) => (
              <div
                key={i}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                  pv.type === "quiz" && pv.correct_index === i ? "bg-emerald-50 font-bold text-emerald-800 ring-1 ring-emerald-300" : "bg-slate-50"
                }`}
              >
                <span className="w-4 text-center">{TILES[i]?.shape}</span>
                <span className="flex-1">{o}</span>
                {pv.type === "quiz" && pv.correct_index === i && <span>✓</span>}
              </div>
            ))}
          </div>
        )}
        {answerBox(pv)}
        <div className="mt-3 grid gap-2">
          <button onClick={() => send(pv.id)} className={`${B} bg-emerald-600 text-lg text-white shadow`}>
            📢 显示给学员 <span className="text-xs opacity-80">(再按 Q)</span>
          </button>
          <button onClick={() => setPreview(null)} className={`${B} bg-white text-sm text-slate-600 ring-1 ring-slate-200`}>
            取消，先不出 <span className="text-xs opacity-60">(Esc)</span>
          </button>
        </div>
      </div>
    );
  } else if (inQuestion && "activity" in state) {
    /* ② 学员正在作答 */
    body = (
      <div>
        <p className="mb-2 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-ink">⚡ 学员正在作答 · 时间到自动公布</p>
        <div className="flex items-center gap-3">
          {(state.kind !== "open" || timedOpen) && <TimerRing ms={remaining} total={state.activity.duration_sec * 1000} />}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-400">
              Q{qNo(state.activity.id)} · {kind(state.activity.type)}
            </p>
            <h3 className="font-bold leading-snug">{state.activity.question}</h3>
          </div>
          {state.kind !== "open" && (
            <div className="text-right">
              <div className="text-2xl font-extrabold tabular-nums">{answered}</div>
              <div className="text-[11px] text-slate-400">/ {viewers} 人作答</div>
            </div>
          )}
        </div>
        {(state.kind === "poll" || state.kind === "quiz") && (
          <div className="mt-2">
            <ResultBars
              options={state.activity.options}
              counts={state.kind === "quiz" ? hostCounts ?? state.counts : state.counts}
              kahoot={state.kind === "quiz"}
            />
          </div>
        )}
        {full && answerBox(full)}
        {timedOpen && state.kind !== "poll" && (
          <p className="mt-2 text-xs text-slate-500">前 10 秒没人回应，虚拟同学会接话或提问一次。抢答时不报答案，也不计分。</p>
        )}
        <div className="mt-3 grid gap-2">
          <button onClick={() => act(state.kind === "poll" ? "close" : "reveal")} className={`${B} bg-emerald-600 text-white`}>
            ✅ {state.kind === "poll" ? "现在截止投票" : "现在公布答案"}（不用等）<span className="text-xs opacity-80"> (A)</span>
          </button>
        </div>
      </div>
    );
  } else if (state.kind === "leaderboard") {
    body = (
      <div>
        <p className="mb-2 rounded-lg bg-gold/30 px-3 py-1.5 text-xs font-bold text-ink">🏆 学员正在看排行榜</p>
        <Leaderboard top={state.top} />
        <div className="mt-3 grid gap-2">
          <button onClick={() => act("idle")} className={`${B} bg-ink text-white`}>
            ✕ 收起，回到投影片 <span className="text-xs opacity-70">(Esc)</span>
          </button>
          {nextBtn}
        </div>
      </div>
    );
  } else if ("activity" in state) {
    /* ③ 已公布答案 */
    body = (
      <div>
        <p className="mb-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">✅ 已公布 · 学员看到答案和讲解</p>
        <p className="text-xs font-bold text-slate-400">
          Q{qNo(state.activity.id)} · {kind(state.activity.type)}
        </p>
        <h3 className="font-bold leading-snug">{state.activity.question}</h3>
        {(state.kind === "poll" || state.kind === "quiz") && (
          <div className="mt-2">
            <ResultBars
              options={state.activity.options}
              counts={state.counts}
              correctIndex={state.kind === "quiz" ? state.correctIndex : null}
              kahoot={state.kind === "quiz"}
            />
          </div>
        )}
        {full && answerBox(full, true)}
        <div className="mt-3 grid gap-2">
          <button onClick={() => act("idle")} className={`${B} bg-ink text-white`}>
            ✕ 收起题目，回到投影片 <span className="text-xs opacity-70">(Esc)</span>
          </button>
          {nextBtn}
          <button onClick={() => act("leaderboard")} className="py-1 text-xs font-semibold text-slate-500 underline">
            🏆 显示排行榜给学员
          </button>
        </div>
      </div>
    );
  } else {
    /* 没有题目：选一题来预览 */
    body = (
      <div>
        {nextBtn}
        <div className="mt-3 space-y-1">
          {dayActs.map((a, i) => {
            const done = started.includes(a.id);
            return (
              <button
                key={a.id}
                onClick={() => setPreview(a.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-lavender ${done ? "text-slate-400" : "text-slate-800"}`}
              >
                <span className="w-7 shrink-0 font-bold">{done ? "✓" : `Q${i + 1}`}</span>
                <span className="min-w-0 flex-1 truncate">{a.question}</span>
                <span className="shrink-0 text-[11px] text-slate-400">{kind(a.type)}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="max-h-[62dvh] overflow-y-auto rounded-2xl bg-white p-4 shadow-sm lg:max-h-[58%] lg:shrink-0">
      <p className="mb-3 text-sm font-bold">⚡ 互动题目 · {dayLabel}</p>
      {body}
    </div>
  );
}

/** 团体免注册入场链接（例如 JB）：拿到链接的人填名字就能进教室 */
function GroupLink({ w, hostKey }: { w: WebinarConfig; hostKey: string }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState("JB");
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  async function make(e?: React.FormEvent) {
    e?.preventDefault();
    setErr("");
    setCopied(false);
    try {
      const r = await api<{ path: string }>("/api/host/group-link", { slug: w.slug, group }, hostKey);
      setLink(location.origin + r.path);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          setOpen((x) => !x);
          if (!link) make();
        }}
        className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-sm font-semibold hover:bg-white/20"
      >
        🔗<span className="hidden sm:inline"> 入场</span>链接
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 pt-20 lg:items-start lg:justify-end lg:pr-4 lg:pt-14" onClick={() => setOpen(false)}>
        <div onClick={(e) => e.stopPropagation()} className="pop-in w-full max-w-[380px] whitespace-normal rounded-2xl bg-white p-4 text-left text-slate-900 shadow-2xl">
          <div className="flex items-start gap-2">
            <p className="flex-1 text-sm font-bold">团体免注册入场链接</p>
            <button onClick={() => setOpen(false)} aria-label="关闭" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-xs text-slate-500">
              ✕
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            发给没在报名页注册的团体（例如 JB 的学生）。打开链接，只要填名字就能直接进教室，名单会标记这个团体。
          </p>
          <form onSubmit={make} className="mt-3 flex gap-2">
            <input
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              placeholder="团体名称，例如 JB"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase outline-none focus:border-brand"
            />
            <button className="rounded-lg bg-brand px-3 py-2 text-sm font-bold text-white">产生</button>
          </form>
          {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
          {link && (
            <>
              <p className="mt-3 break-all rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-700">{link}</p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setCopied(true);
                    } catch {}
                  }}
                  className="flex-1 rounded-lg bg-slate-900 py-2 text-sm font-bold text-white"
                >
                  {copied ? "✅ 已复制" : "📋 复制链接"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`📺 ${w.cohort} 直播课入场链接（点开填名字就能进）：\n${link}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 rounded-lg bg-emerald-600 py-2 text-center text-sm font-bold text-white"
                >
                  WhatsApp 分享
                </a>
              </div>
            </>
          )}
        </div>
        </div>
      )}
    </>
  );
}

/** 彩排后清空作答、分数和「已出题」记录 */
function ResetBox({ act }: { act: (a: string) => Promise<void> }) {
  const [arm, setArm] = useState(false);
  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl bg-white p-3 text-sm shadow-sm">
      <span className="flex-1 text-slate-500">彩排完？清空所有作答、分数和「已出题」记录，正式直播从 Q1 开始。</span>
      <button
        onClick={() => {
          if (!arm) {
            setArm(true);
            setTimeout(() => setArm(false), 4000);
            return;
          }
          setArm(false);
          act("reset");
        }}
        className={`shrink-0 rounded-lg px-3 py-2 font-bold ${arm ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700"}`}
      >
        {arm ? "再按一次确认" : "清空"}
      </button>
    </div>
  );
}

function Bank({
  w,
  hostKey,
  acts,
  reload,
  act,
  goCtrl,
  days,
}: {
  w: WebinarConfig;
  hostKey: string;
  acts: Activity[];
  reload: () => Promise<void>;
  act: (a: string, id?: string) => Promise<void>;
  goCtrl: () => void;
  days: { key: string; label: string; theme: string }[];
}) {
  type T = "poll" | "quiz" | "open";
  const empty = {
    type: "quiz" as T,
    question: "",
    options: ["", "", "", "", ""],
    correct_index: 0,
    duration_sec: 30,
    explanation: "",
    day: days[0]?.key ?? "",
  };
  const [f, setF] = useState<typeof empty & { id?: string; sort?: number }>(empty);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      await api("/api/host/activities", { ...f, slug: w.slug }, hostKey);
      setF(empty);
      setOpen(false);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function del(id: string) {
    await fetch(`/api/host/activities?id=${id}`, { method: "DELETE", headers: { "x-host-key": hostKey } });
    reload();
  }
  const inp = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand";
  const typeLabel: Record<T, string> = { quiz: "⚡ 抢答（有答案）", poll: "📊 投票（没答案）", open: "💬 讨论题（聊天室回答）" };

  const groups = [
    ...days.map((d) => ({ key: d.key, title: `${d.label} · ${d.theme}` })),
    { key: "", title: "未分日期" },
  ]
    .map((g) => ({ ...g, items: acts.filter((a) => (a.day ?? "") === g.key || (g.key === "" && !days.some((d) => d.key === a.day))) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-3">
      {!open && (
        <button onClick={() => setOpen(true)} className="w-full rounded-xl border-2 border-dashed border-slate-300 py-3 font-semibold text-slate-500">
          ＋ 新增题目
        </button>
      )}
      {open && (
        <form onSubmit={save} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <div className="grid grid-cols-3 gap-2">
            {(["quiz", "poll", "open"] as const).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setF({ ...f, type: t, duration_sec: 30 })}
                className={`rounded-lg px-1 py-2 text-xs font-semibold ${f.type === t ? "bg-brand text-white" : "bg-slate-100"}`}
              >
                {typeLabel[t]}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm">
            哪一晚
            <select value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} className={inp + " min-w-0 flex-1"}>
              {days.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label} {d.theme}
                </option>
              ))}
              <option value="">不分日期</option>
            </select>
          </label>
          <textarea
            required
            value={f.question}
            onChange={(e) => setF({ ...f, question: e.target.value })}
            placeholder="题目"
            rows={2}
            className={inp}
          />
          {f.type !== "open" &&
            f.options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md text-white ${TILES[i].bg}`}>{TILES[i].shape}</span>
                <input
                  value={o}
                  onChange={(e) => setF({ ...f, options: f.options.map((x, j) => (j === i ? e.target.value : x)) })}
                  placeholder={`选项 ${String.fromCharCode(65 + i)}${i >= 2 ? "（可不填）" : ""}`}
                  className={inp}
                />
                {f.type === "quiz" && (
                  <label className="flex shrink-0 items-center gap-1 text-xs">
                    <input type="radio" checked={f.correct_index === i} onChange={() => setF({ ...f, correct_index: i })} />
                    正确
                  </label>
                )}
              </div>
            ))}
          <textarea
            value={f.explanation}
            onChange={(e) => setF({ ...f, explanation: e.target.value })}
            placeholder={f.type === "open" && w.slug === "lansidai" ? "参考答案 / 讲解（公布后才显示，带聊时不会照读）" : "讲解（公布答案时显示，可不填）"}
            rows={3}
            className={inp}
          />
          {w.slug === "lansidai" && f.type !== "poll" ? (
            <p className="text-xs text-slate-500">每轮 30 秒 · 前 10 秒优先让学员回答</p>
          ) : f.type !== "open" && (
            <label className="flex items-center gap-2 text-sm">
              时间（秒）
              <input
                type="number"
                min={5}
                max={120}
                value={f.duration_sec}
                onChange={(e) => setF({ ...f, duration_sec: Number(e.target.value) })}
                className={inp + " w-24"}
              />
            </label>
          )}
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => { setOpen(false); setF(empty); }} className="flex-1 rounded-lg bg-slate-100 py-2.5 font-semibold">
              取消
            </button>
            <button className="flex-1 rounded-lg bg-brand py-2.5 font-semibold text-white">保存</button>
          </div>
        </form>
      )}

      {groups.map((g) => (
        <div key={g.key || "none"} className="space-y-2">
          <p className="pt-2 text-xs font-bold text-brand">{g.title}</p>
          {g.items.map((a, i) => (
            <div key={a.id} className="rounded-2xl bg-white p-3 shadow-sm">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-xs text-slate-400">Q{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <span className={`text-xs font-bold ${a.type === "quiz" ? "text-amber-600" : "text-brand"}`}>
                    {a.type === "quiz" ? `⚡ 抢答 · ${a.duration_sec}s` : a.type === "open" ? (w.slug === "lansidai" ? "💬 讨论题 · 30s" : "💬 讨论题") : `📊 投票 · ${a.duration_sec}s`}
                  </span>
                  <p className="font-semibold leading-snug">{a.question}</p>
                  {a.options.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      {a.options.map((o, j) => (
                        <span key={j} className={j === a.correct_index ? "font-bold text-emerald-600" : ""}>
                          {j > 0 && " / "}
                          {String.fromCharCode(65 + j)}. {o}
                        </span>
                      ))}
                    </p>
                  )}
                  {a.explanation && <p className="mt-1 line-clamp-2 text-xs text-slate-400">💡 {a.explanation}</p>}
                </div>
                <button
                  onClick={async () => {
                    await act("start", a.id);
                    goCtrl();
                  }}
                  className="shrink-0 rounded-lg bg-brand px-3 py-2 text-sm font-bold text-white"
                >
                  ▶ 开始
                </button>
              </div>
              <div className="mt-2 flex justify-end gap-3 text-xs text-slate-400">
                <button
                  onClick={() => {
                    setF({
                      id: a.id,
                      sort: a.sort,
                      type: a.type,
                      question: a.question,
                      options: [...a.options, "", "", "", "", ""].slice(0, 5),
                      correct_index: a.correct_index ?? 0,
                      duration_sec: a.duration_sec,
                      explanation: a.explanation ?? "",
                      day: a.day ?? "",
                    });
                    setOpen(true);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  编辑
                </button>
                <button onClick={() => del(a.id)} className="text-red-400">
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function L({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs font-semibold text-slate-500">
      {t}
      <div className="mt-1">{children}</div>
    </label>
  );
}

/* ---------------- 页面内容编辑 ---------------- */
function ContentEditor({ w, hostKey }: { w: WebinarConfig; hostKey: string }) {
  const [c, setC] = useState<Content | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ content: Content }>(`/api/host/content?slug=${w.slug}`, undefined, hostKey).then((r) => setC(r.content));
  }, [w.slug, hostKey]);
  if (!c) return <p className="text-slate-400">载入中…</p>;

  const save = async (reset = false) => {
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ content: Content }>("/api/host/content", { slug: w.slug, content: c, reset }, hostKey);
      setC(r.content);
      // 先帮访客「暖」一次页面，让下一个打开的人直接看到新内容
      await Promise.all([`/w/${w.slug}`, `/live/${w.slug}`].map((u) => fetch(u, { cache: "no-store" }).catch(() => {})));
      await new Promise((ok) => setTimeout(ok, 1500));
      setMsg("✅ 已保存，报名页和直播教室已更新");
    } catch (e) {
      setMsg("❌ " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const inp = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand";
  const setDay = (i: number, patch: Partial<Content["days"][number]>) =>
    setC({ ...c, days: c.days.map((d, j) => (j === i ? { ...d, ...patch } : d)) });

  return (
    <div className="space-y-4 pb-10">
      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h3 className="font-bold">标题</h3>
        <L t="活动名称">
          <input className={inp} value={c.eventName} onChange={(e) => setC({ ...c, eventName: e.target.value })} />
        </L>
        <L t="主标题（每行一句）">
          <textarea
            className={inp}
            rows={2}
            value={c.titleLines.join("\n")}
            onChange={(e) => setC({ ...c, titleLines: e.target.value.split("\n") })}
          />
        </L>
        <L t="副标题">
          <input className={inp} value={c.subtitle} onChange={(e) => setC({ ...c, subtitle: e.target.value })} />
        </L>
        <L t="宣传标语">
          <input className={inp} value={c.slogan} onChange={(e) => setC({ ...c, slogan: e.target.value })} />
        </L>
        <L t="适合对象（用 | 分开）">
          <input
            className={inp}
            value={c.audience.join("|")}
            onChange={(e) => setC({ ...c, audience: e.target.value.split("|") })}
          />
        </L>
      </div>

      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h3 className="font-bold">课程日期与流程</h3>
        <L t="区块标题">
          <input className={inp} value={c.agendaTitle} onChange={(e) => setC({ ...c, agendaTitle: e.target.value })} />
        </L>
        {c.days.map((d, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <L t="标签">
                <input className={inp} value={d.label} onChange={(e) => setDay(i, { label: e.target.value })} />
              </L>
              <L t="主题">
                <input className={inp} value={d.theme} onChange={(e) => setDay(i, { theme: e.target.value })} />
              </L>
              <L t="开始（马来西亚时间）">
                <input
                  type="datetime-local"
                  className={inp}
                  value={toLocalInput(d.start)}
                  onChange={(e) => setDay(i, { start: fromLocalInput(e.target.value) })}
                />
              </L>
              <L t="结束">
                <input
                  type="datetime-local"
                  className={inp}
                  value={toLocalInput(d.end)}
                  onChange={(e) => setDay(i, { end: fromLocalInput(e.target.value) })}
                />
              </L>
            </div>
            <p className="text-xs font-semibold text-slate-500">流程</p>
            {d.agenda.map((a, k) => (
              <div key={k} className="flex gap-2">
                <input
                  className={inp + " w-24"}
                  value={a.time}
                  onChange={(e) => setDay(i, { agenda: d.agenda.map((x, j) => (j === k ? { ...x, time: e.target.value } : x)) })}
                />
                <input
                  className={inp}
                  value={a.text}
                  onChange={(e) => setDay(i, { agenda: d.agenda.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)) })}
                />
                <button type="button" className="shrink-0 whitespace-nowrap text-xs text-red-400" onClick={() => setDay(i, { agenda: d.agenda.filter((_, j) => j !== k) })}>
                  删除
                </button>
              </div>
            ))}
            <button
              type="button"
              className="text-xs font-semibold text-brand"
              onClick={() => setDay(i, { agenda: [...d.agenda, { time: "", text: "" }] })}
            >
              ＋ 加一行
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h3 className="font-bold">这堂课你会得到（4 张卡片）</h3>
        {c.gains.map((g, i) => (
          <div key={i} className="flex gap-2">
            <select
              className={inp + " w-24"}
              value={g.icon}
              onChange={(e) => setC({ ...c, gains: c.gains.map((x, j) => (j === i ? { ...x, icon: e.target.value as typeof g.icon } : x)) })}
            >
              {ICON_NAMES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <div className="flex-1 space-y-1">
              <input
                className={inp}
                value={g.title}
                onChange={(e) => setC({ ...c, gains: c.gains.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })}
              />
              <textarea
                className={inp}
                rows={2}
                value={g.text}
                onChange={(e) => setC({ ...c, gains: c.gains.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
              />
            </div>
          </div>
        ))}
        <L t="课程特色（用 | 分开）">
          <input className={inp} value={c.features.join("|")} onChange={(e) => setC({ ...c, features: e.target.value.split("|") })} />
        </L>
      </div>

      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <h3 className="font-bold">导师</h3>
        <L t="名字">
          <input className={inp} value={c.speaker.name} onChange={(e) => setC({ ...c, speaker: { ...c.speaker, name: e.target.value } })} />
        </L>
        <L t="头衔（每行一个）">
          <textarea
            className={inp}
            rows={3}
            value={c.speaker.roles.join("\n")}
            onChange={(e) => setC({ ...c, speaker: { ...c.speaker, roles: e.target.value.split("\n") } })}
          />
        </L>
        <L t="照片网址（可留空）">
          <input
            className={inp}
            value={c.speaker.photo ?? ""}
            onChange={(e) => setC({ ...c, speaker: { ...c.speaker, photo: e.target.value } })}
          />
        </L>
      </div>

      <div className="sticky bottom-0 flex gap-2 bg-slate-100 py-3">
        <button disabled={busy} onClick={() => save(false)} className="flex-1 rounded-xl bg-brand py-3 font-bold text-white disabled:opacity-50">
          {busy ? "保存中…" : "保存"}
        </button>
        <button disabled={busy} onClick={() => save(true)} className="rounded-xl bg-white px-4 py-3 text-sm text-slate-500 ring-1 ring-slate-200">
          还原预设
        </button>
      </div>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}

function useSales(w: WebinarConfig, hostKey: string, everyMs = 8000) {
  const [d, setD] = useState<{ paidCount: number; revenue: number; pendingCount: number; orders: (Order & { session_label: string })[] } | null>(null);
  const load = useCallback(
    () =>
      api<{ paidCount: number; revenue: number; pendingCount: number; orders: (Order & { session_label: string })[] }>(
        `/api/host/orders?slug=${w.slug}`,
        undefined,
        hostKey
      )
        .then(setD)
        .catch(() => {}),
    [w.slug, hostKey]
  );
  useEffect(() => {
    load();
    const t = setInterval(load, everyMs);
    return () => clearInterval(t);
  }, [load, everyMs]);
  return { d, load };
}

function OfferToggle({
  w,
  hostKey,
  offer,
  toggleOffer,
}: {
  w: WebinarConfig;
  hostKey: string;
  offer: { open: boolean; v: number };
  toggleOffer: (open: boolean) => Promise<void>;
}) {
  const { d } = useSales(w, hostKey, 5000);
  const [busy, setBusy] = useState(false);
  const click = async () => {
    setBusy(true);
    await toggleOffer(!offer.open).finally(() => setBusy(false));
  };
  return offer.open ? (
    <div className="rounded-2xl bg-gradient-to-r from-amber-400 to-gold p-4 text-ink shadow-sm">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">🎓 报名弹窗开放中 · 所有学员都看到了</p>
          <p className="mt-0.5 text-xs opacity-80">
            已付款 <b className="text-base tabular-nums">{d?.paidCount ?? 0}</b> 人 · {money(d?.revenue ?? 0)}
            {d?.pendingCount ? ` · ${d.pendingCount} 人正在付款` : ""}
          </p>
        </div>
        <button disabled={busy} onClick={click} className="shrink-0 rounded-xl bg-ink px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
          关闭弹窗
        </button>
      </div>
    </div>
  ) : (
    <button
      disabled={busy}
      onClick={click}
      className="w-full rounded-2xl bg-gold px-4 py-4 text-lg font-extrabold text-ink shadow-sm transition active:scale-[0.98] disabled:opacity-50"
    >
      🎓 开放正式课程报名（全部学员弹出）
    </button>
  );
}

function Sales({
  w,
  hostKey,
  offer,
  toggleOffer,
}: {
  w: WebinarConfig;
  hostKey: string;
  offer: { open: boolean; v: number };
  toggleOffer: (open: boolean) => Promise<void>;
}) {
  const { d, load } = useSales(w, hostKey);
  const [sessions, setSessions] = useState<SessionAvail[]>([]);
  const empty = { label: "", starts_at: "", location: "", capacity: 20 };
  const [f, setF] = useState<typeof empty & { id?: string; active?: boolean }>(empty);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");

  const loadSessions = useCallback(
    () => api<{ sessions: SessionAvail[] }>(`/api/host/sessions?slug=${w.slug}`, undefined, hostKey).then((r) => setSessions(r.sessions)),
    [w.slug, hostKey]
  );
  useEffect(() => {
    loadSessions();
    const t = setInterval(loadSessions, 10000);
    return () => clearInterval(t);
  }, [loadSessions]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      // datetime-local 没有时区 → 当作马来西亚时间
      const iso = f.starts_at.length === 16 ? `${f.starts_at}:00+08:00` : f.starts_at;
      await api("/api/host/sessions", { ...f, starts_at: iso, slug: w.slug }, hostKey);
      setF(empty);
      setOpen(false);
      loadSessions();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function del(id: string) {
    await fetch(`/api/host/sessions?id=${id}`, { method: "DELETE", headers: { "x-host-key": hostKey } });
    loadSessions();
  }
  const toLocal = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 8 * 3600000);
    return d.toISOString().slice(0, 16);
  };
  const inp = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand";
  const badge: Record<string, string> = {
    paid: "bg-emerald-100 text-emerald-700",
    pending: "bg-amber-100 text-amber-700",
    cancelled: "bg-slate-100 text-slate-500",
    expired: "bg-slate-100 text-slate-500",
  };
  const label: Record<string, string> = { paid: "已付款", pending: "付款中", cancelled: "已取消", expired: "已过期" };

  return (
    <div className="space-y-4">
      <OfferToggle w={w} hostKey={hostKey} offer={offer} toggleOffer={toggleOffer} />

      <div className="grid grid-cols-3 gap-2">
        {[
          [String(d?.paidCount ?? 0), "已付款"],
          [money(d?.revenue ?? 0), "收入"],
          [String(d?.pendingCount ?? 0), "付款中"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="truncate text-xl font-extrabold tabular-nums">{v}</div>
            <div className="text-xs text-slate-500">{l}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center">
          <h3 className="flex-1 font-bold">📅 开课日期与名额</h3>
          {!open && (
            <button onClick={() => setOpen(true)} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">
              ＋ 新增
            </button>
          )}
        </div>
        {open && (
          <form onSubmit={save} className="mb-4 space-y-2 rounded-xl bg-slate-50 p-3">
            <input required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="名称，例如：第 1 期 · 12月20–21日" className={inp} />
            <label className="block text-xs text-slate-500">
              开课时间（马来西亚时间）
              <input required type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} className={inp + " mt-1"} />
            </label>
            <input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="地点（例如：Subang Jaya 培训中心 / 线上）" className={inp} />
            <label className="flex items-center gap-2 text-sm">
              名额
              <input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} className={inp + " w-24"} />
            </label>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => { setOpen(false); setF(empty); }} className="flex-1 rounded-lg bg-white py-2 font-semibold ring-1 ring-slate-200">
                取消
              </button>
              <button className="flex-1 rounded-lg bg-brand py-2 font-semibold text-white">保存</button>
            </div>
          </form>
        )}
        {sessions.length === 0 && !open && <p className="text-sm text-slate-500">还没有开课日期，学员报名页会显示「日期还没公布」。</p>}
        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className={`rounded-xl border border-slate-100 p-3 ${s.active ? "" : "opacity-50"}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {s.label} {!s.active && <span className="text-xs text-slate-400">（已关闭）</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {fmtDate(s.starts_at).date} {fmtDate(s.starts_at).time.split("（")[0]} {s.location && `· ${s.location}`}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-extrabold tabular-nums">
                    {s.paid}/{s.capacity}
                  </div>
                  <div className="text-[11px] text-slate-400">已付 / 名额</div>
                </div>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (s.paid / s.capacity) * 100)}%` }} />
              </div>
              <div className="mt-2 flex justify-end gap-3 text-xs text-slate-400">
                <button
                  onClick={() => {
                    setF({ id: s.id, label: s.label, starts_at: toLocal(s.starts_at), location: s.location, capacity: s.capacity, active: s.active });
                    setOpen(true);
                  }}
                >
                  编辑
                </button>
                {s.active ? (
                  <button onClick={() => del(s.id)} className="text-red-400">
                    {s.taken > 0 ? "关闭报名" : "删除"}
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      await api("/api/host/sessions", { ...s, slug: w.slug, active: true }, hostKey);
                      loadSessions();
                    }}
                  >
                    重新开放
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <h3 className="flex-1 font-bold">🧾 订单</h3>
          <button onClick={load} className="text-xs text-slate-400">刷新</button>
          <a
            href={`/api/host/orders?slug=${w.slug}&format=csv&key=${encodeURIComponent(hostKey)}`}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            ⬇ CSV
          </a>
        </div>
        {!d?.orders.length && <p className="text-sm text-slate-500">还没有订单</p>}
        <div className="divide-y divide-slate-100">
          {d?.orders.map((o) => (
            <div key={o.id} className="flex items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {o.name} <span className="font-mono text-xs text-slate-400">{o.code}</span>
                </p>
                <p className="truncate text-xs text-slate-500">
                  +{o.phone} · {o.session_label}
                </p>
              </div>
              <span className="tabular-nums">{money(o.amount, o.currency)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badge[o.status]}`}>{label[o.status]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
