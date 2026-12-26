"use client";

import { useEffect, useRef, useState } from "react";
import { isTrackReference, useTracks, VideoTrack } from "@livekit/components-react";
import { Track } from "livekit-client";
import type { ChatMsg, LeaderRow, LiveState } from "@/lib/types";

/* ---------------- Kahoot 风格的四色选项 ---------------- */
export const TILES = [
  { bg: "bg-k-red", shape: "▲" },
  { bg: "bg-k-blue", shape: "◆" },
  { bg: "bg-k-yellow", shape: "●" },
  { bg: "bg-k-green", shape: "■" },
  { bg: "bg-k-purple", shape: "★" },
];

/** 公布答案后显示的讲解 / 参考答案 */
export function Explain({ text, title = "老师讲解" }: { text?: string | null; title?: string }) {
  if (!text) return null;
  return (
    <div className="mt-4 rounded-2xl border border-lilac bg-lavender/50 p-4">
      <p className="mb-1 text-xs font-bold text-brand">💡 {title}</p>
      <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{text}</p>
    </div>
  );
}

export const EMOJIS = ["👍", "❤️", "😂", "👏", "🔥", "😮"];

/* ---------------- 老师画面（投影片 / 摄像头 / 分享屏幕） ---------------- */
export function Stage({
  waitingText = "等待老师开播…",
  compact,
  slide,
  fill,
  children,
}: {
  waitingText?: string;
  compact?: boolean;
  /** 投影片图片网址；有的话投影片当主画面，老师镜头缩小在右下角 */
  slide?: string | null;
  /** 全屏：填满外框 */
  fill?: boolean;
  children?: React.ReactNode;
}) {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: false },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  ).filter(isTrackReference).filter((t) => t.participant.identity === "host" && !t.publication.isMuted);

  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare);
  const cam = tracks.find((t) => t.source === Track.Source.Camera);
  const main = slide ? null : screen ?? cam;
  const pip = slide ? cam : screen && cam ? cam : null;

  const box = fill
    ? "h-full w-full"
    : compact
    ? "h-[24vh] md:aspect-video md:h-auto"
    : "aspect-video";

  return (
    <div className={`relative w-full overflow-hidden bg-black transition-all ${box}`}>
      {slide ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={slide} alt="" draggable={false} className="h-full w-full select-none object-contain" />
      ) : main ? (
        <VideoTrack trackRef={main} className="h-full w-full object-contain" />
      ) : (
        <div className="grid h-full w-full place-items-center text-white/70">
          <div className="text-center">
            <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
            <p className="text-sm">{waitingText}</p>
          </div>
        </div>
      )}
      {pip && (
        <div
          className={`absolute bottom-2 right-2 overflow-hidden rounded-lg shadow-lg ring-2 ring-white/50 ${
            fill ? "w-[22%] min-w-[120px] max-w-[300px]" : "w-[26%] min-w-[84px]"
          }`}
        >
          <VideoTrack trackRef={pip} className="aspect-video w-full object-cover" />
        </div>
      )}
      {children}
    </div>
  );
}

/** 预先载入接下来的投影片，换页时不会闪白 */
export function usePreload(urls: (string | null | undefined)[]) {
  const key = urls.filter(Boolean).join("|");
  useEffect(() => {
    for (const u of key.split("|")) {
      if (!u) continue;
      const img = new Image();
      img.src = u;
    }
  }, [key]);
}

/* ---------------- 弹幕 ---------------- */
type Bullet = { id: number; text: string; lane: number; host?: boolean; mine?: boolean; bot?: boolean };
export function useDanmaku(lanes = 7) {
  const [items, setItems] = useState<Bullet[]>([]);
  const idRef = useRef(0);
  const laneFree = useRef<number[]>(Array(lanes).fill(0));
  const add = (text: string, opt: { host?: boolean; mine?: boolean; bot?: boolean } = {}) => {
    const now = Date.now();
    // 找最早空出来的跑道；太挤就丢掉（一千人一起刷也不会卡）
    let lane = 0;
    for (let i = 1; i < lanes; i++) if (laneFree.current[i] < laneFree.current[lane]) lane = i;
    if (laneFree.current[lane] > now + 2500 && !opt.mine && !opt.host) return;
    laneFree.current[lane] = Math.max(now, laneFree.current[lane]) + 1400 + text.length * 60;
    setItems((cur) => {
      if (cur.length > 40 && !opt.mine && !opt.host) return cur;
      const id = ++idRef.current;
      setTimeout(() => setItems((c) => c.filter((b) => b.id !== id)), 9000);
      return [...cur, { id, text: text.slice(0, 60), lane, ...opt }];
    });
  };
  return { items, add };
}
export function DanmakuLayer({ items, lanes = 7 }: { items: Bullet[]; lanes?: number }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[13%] h-[50%] overflow-hidden">
      {items.map((b) => (
        <span
          key={b.id}
          className={`danmaku absolute left-full whitespace-nowrap text-[clamp(15px,2.4vw,24px)] font-bold ${
            b.host ? "text-gold-light" : b.mine ? "rounded-full border border-white/80 px-2 text-white" : "text-white"
          }`}
          style={{ top: `${(b.lane / lanes) * 100}%` }}
        >
          {b.host ? "👩‍🏫 " : b.bot ? "虚拟同学 · " : ""}
          {b.text}
        </span>
      ))}
    </div>
  );
}

/** 全屏左下角的聊天（最新几条，像 FB 直播） */
export function OverlayChat({ msgs, max = 6 }: { msgs: ChatMsg[]; max?: number }) {
  const list = msgs.slice(-max);
  return (
    <div className="pointer-events-none flex flex-col items-start gap-1">
      {list.some(m => m.bot) && (
        <span className="rounded-lg bg-black/70 px-2 py-1 text-xs text-purple-200">紫色名字是虚拟同学</span>
      )}
      {list.map((m, i) => (
        <div
          key={m.id}
          className={`chat-in max-w-full rounded-2xl px-3 py-1.5 text-[14px] leading-snug text-white shadow ${
            m.mine ? "bg-brand/85" : m.host ? "bg-amber-600/85" : m.bot ? "bg-indigo-900/70" : "bg-black/55"
          }`}
          style={{ opacity: 0.55 + (0.45 * (i + 1)) / list.length }}
        >
          <span className={m.bot ? "mr-1.5 font-bold text-purple-200" : "mr-1.5 font-bold text-white/80"}>
            {m.mine ? "我" : m.host ? `👩‍🏫 ${m.name}` : m.name}
          </span>
          {m.text}
        </div>
      ))}
    </div>
  );
}

/** 全屏底部的输入列（透明） */
export function OverlayInput({ onSend, onEmoji }: { onSend: (t: string) => void; onEmoji: (e: string) => void }) {
  const [text, setText] = useState("");
  const [cool, setCool] = useState(false);
  const [emo, setEmo] = useState(false);
  const last = useRef(0);
  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (Date.now() - last.current < 2500) {
      setCool(true);
      setTimeout(() => setCool(false), 1200);
      return;
    }
    last.current = Date.now();
    onSend(t.slice(0, 200));
    setText("");
  }
  return (
    <div className="relative">
      {emo && (
        <div className="absolute bottom-full left-0 mb-2 flex gap-1 rounded-full bg-black/60 p-1.5 backdrop-blur">
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => onEmoji(e)} className="grid h-10 w-10 place-items-center rounded-full text-xl active:scale-125">
              {e}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={send} className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setEmo((x) => !x)}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/50 text-xl backdrop-blur"
          aria-label="表情"
        >
          {emo ? "✕" : "😀"}
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={200}
          placeholder={cool ? "慢一点，2 秒后再发 🙂" : "说点什么 / 问老师问题…"}
          className="h-10 min-w-0 flex-1 rounded-full border border-white/25 bg-black/45 px-4 text-base text-white outline-none backdrop-blur placeholder:text-white/60 focus:border-white/60"
        />
        <button className="h-10 shrink-0 rounded-full bg-brand px-4 font-semibold text-white">发送</button>
      </form>
    </div>
  );
}

/* ---------------- 飘起来的表情 ---------------- */
type Floater = { id: number; emoji: string; left: number };
export function useFloaters() {
  const [items, setItems] = useState<Floater[]>([]);
  const idRef = useRef(0);
  const add = (emoji: string) => {
    setItems((cur) => {
      if (cur.length > 30) return cur; // 一千人一起按也不会卡
      const id = ++idRef.current;
      setTimeout(() => setItems((c) => c.filter((f) => f.id !== id)), 2700);
      return [...cur, { id, emoji, left: 8 + Math.random() * 84 }];
    });
  };
  return { items, add };
}
export function FloaterLayer({ items }: { items: Floater[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((f) => (
        <span key={f.id} className="emoji-float absolute bottom-2 text-3xl" style={{ left: `${f.left}%` }}>
          {f.emoji}
        </span>
      ))}
    </div>
  );
}

/* ---------------- 聊天 ---------------- */
export function ChatList({ msgs, compact }: { msgs: ChatMsg[]; compact?: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // 只有本来就在底部时才自动滚
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) end.current?.scrollIntoView({ block: "end" });
  }, [msgs]);
  return (
    <div ref={box} className={`overflow-y-auto px-3 ${compact ? "py-1" : "py-2"} space-y-1.5`}>
      {msgs.some(m => m.bot) && (
        <p className="sticky top-0 bg-white py-1 text-xs text-slate-500">
          <span className="font-semibold text-brand">紫色名字</span>是虚拟同学，负责带大家讨论。
        </p>
      )}
      {msgs.length === 0 && <p className="py-6 text-center text-sm text-slate-400">还没有留言，打个招呼吧 👋</p>}
      {msgs.map((m) => (
        <div key={m.id} className="text-[14px] leading-snug">
          <span className={`mr-1.5 font-semibold ${m.bot ? "text-brand" : m.host ? "text-amber-600" : "text-slate-500"}`}>
            {m.host ? "👩‍🏫 " : ""}{m.name}
            {m.bot && <span className="sr-only">（虚拟同学）</span>}
          </span>
          <span className={m.host ? "font-medium text-slate-900" : "text-slate-800"}>{m.text}</span>
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}

export function ChatInput({
  onSend,
  onEmoji,
  disabled,
  flush,
}: {
  onSend: (text: string) => void;
  onEmoji: (e: string) => void;
  disabled?: boolean;
  /** 下面还有东西（例如报名横幅）时，不用留手机底部安全距离 */
  flush?: boolean;
}) {
  const [text, setText] = useState("");
  const last = useRef(0);
  const [cool, setCool] = useState(false);
  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (Date.now() - last.current < 2500) {
      setCool(true);
      setTimeout(() => setCool(false), 1200);
      return;
    }
    last.current = Date.now();
    onSend(t.slice(0, 200));
    setText("");
  }
  const lastEmoji = useRef(0);
  return (
    <div className={`border-t border-slate-200 bg-white px-2 pt-2 ${flush ? "pb-2" : "pb-[max(env(safe-area-inset-bottom),8px)]"}`}>
      <div className="mb-2 flex justify-between px-1">
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => {
              if (Date.now() - lastEmoji.current < 350) return;
              lastEmoji.current = Date.now();
              onEmoji(e);
            }}
            className="grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-xl transition active:scale-125"
          >
            {e}
          </button>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          maxLength={200}
          placeholder={cool ? "慢一点，2 秒后再发 🙂" : "说点什么…"}
          className="min-w-0 flex-1 rounded-full bg-slate-100 px-4 py-2.5 text-base outline-none focus:ring-2 focus:ring-brand/30"
        />
        <button className="rounded-full bg-brand px-4 font-semibold text-white disabled:opacity-50" disabled={disabled}>
          发送
        </button>
      </form>
    </div>
  );
}

/* ---------------- 倒计时 ---------------- */
export function useRemaining(state: LiveState, offset: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  if (state.kind !== "quiz" && state.kind !== "poll" && state.kind !== "open") return 0;
  const end = state.startedAt + state.activity.duration_sec * 1000;
  return Math.min(state.activity.duration_sec * 1000, Math.max(0, end - (now + offset)));
}

export function TimerRing({ ms, total }: { ms: number; total: number }) {
  const s = Math.ceil(ms / 1000);
  const pct = total > 0 ? ms / total : 0;
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-14 w-14 shrink-0">
      <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#e2e8f0" strokeWidth="5" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={s <= 5 ? "#e21b3c" : "#4f46e5"}
          strokeWidth="5"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset .2s linear" }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-lg font-extrabold tabular-nums">{s}</span>
    </div>
  );
}

/* ---------------- 结果条 ---------------- */
export function ResultBars({
  options,
  counts,
  correctIndex,
  mine,
  kahoot,
}: {
  options: string[];
  counts: number[];
  correctIndex?: number | null;
  mine?: number | null;
  kahoot?: boolean;
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-2">
      {options.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0;
        const right = correctIndex === i;
        const faded = correctIndex != null && !right;
        return (
          <div key={i} className={`relative overflow-hidden rounded-xl bg-slate-100 ${faded ? "opacity-50" : ""}`}>
            <div
              className={`absolute inset-y-0 left-0 ${kahoot ? TILES[i].bg : "bg-brand/20"} ${kahoot ? "opacity-90" : ""}`}
              style={{ width: `${pct}%`, transition: "width .6s ease" }}
            />
            <div className={`relative flex items-center gap-2 px-3 py-2.5 text-[15px] ${kahoot && pct > 55 ? "text-white" : ""}`}>
              {kahoot && <span className="w-4 text-center">{TILES[i].shape}</span>}
              <span className="flex-1 font-medium">
                {o} {mine === i && <span className="ml-1 text-xs opacity-70">（我）</span>}
              </span>
              {right && <span className="rounded bg-emerald-500 px-1.5 text-xs font-bold text-white">✓ 正确</span>}
              <span className="tabular-nums font-semibold">{pct}%</span>
              <span className="w-10 text-right text-xs tabular-nums opacity-60">{counts[i]}</span>
            </div>
          </div>
        );
      })}
      <p className="text-right text-xs text-slate-400">{total} 人作答</p>
    </div>
  );
}

/* ---------------- 排行榜 ---------------- */
export function Leaderboard({ top, meId }: { top: LeaderRow[]; meId?: string }) {
  if (top.length === 0) return <p className="py-6 text-center text-slate-500">还没有人得分</p>;
  const podium = [top[1], top[0], top[2]];
  const h = ["h-16", "h-24", "h-12"];
  const medal = ["🥈", "🥇", "🥉"];
  return (
    <div>
      <div className="flex items-end justify-center gap-2">
        {podium.map((p, i) =>
          p ? (
            <div key={p.id} className="flex w-1/3 flex-col items-center">
              <span className="text-2xl">{medal[i]}</span>
              <span className={`max-w-full truncate text-sm font-bold ${p.id === meId ? "text-brand" : ""}`}>{p.name}</span>
              <span className="text-xs tabular-nums text-slate-500">{p.score}</span>
              <div className={`mt-1 w-full rounded-t-lg ${h[i]} ${i === 1 ? "bg-gold" : "bg-slate-300"}`} />
            </div>
          ) : (
            <div key={i} className="w-1/3" />
          )
        )}
      </div>
      <ol className="mt-3 space-y-1">
        {top.slice(3).map((p, i) => (
          <li
            key={p.id}
            className={`flex items-center rounded-lg px-3 py-1.5 text-sm ${p.id === meId ? "bg-brand/10 font-semibold" : "bg-slate-50"}`}
          >
            <span className="w-6 text-slate-400">{i + 4}</span>
            <span className="flex-1 truncate">{p.name}</span>
            <span className="tabular-nums">{p.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
