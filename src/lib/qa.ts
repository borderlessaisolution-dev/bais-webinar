import type { ChatMsg, LiveState } from "./types";

export const QA_SECONDS = 30;
export const WAIT_MS = 10_000;
export const BOT_NAMES = [
  "Mei Ling Tan", "李佳欣", "Yee Wen Lim", "黄欣怡", "Joanne Goh",
  "王凯雯", "Siew Mei Chan", "陈慧敏", "Jia Hui Teh", "Pei Shan Liew",
  "刘慧恩", "Carmen Yap", "蔡静雯", "Wei Ling Ooi", "Elaine Lau",
  "周佳颖", "Xin Yi Koh", "郑丽珊", "Wai Yee Ho", "Mandy Yeo",
  "王美琪", "Shu Fen Lim", "颜诗敏", "Chui Ling Foo", "Rachel Toh",
  "陈慧婷", "Jia Min Sim", "彭雪莉", "Kelly Khoo", "苏佩仪",
] as const;

// Only accept these packets on the room service channel (no participant sender).
export function slideMessage(p: ChatMsg & { slideVersion?: number; line?: string }): ChatMsg | null {
  if (!p.bot || !p.slideVersion || p.id !== "slide:" + p.slideVersion ||
      typeof p.line !== "string" || !BOT_NAMES.some(n => n === p.name)) return null;
  return { id: p.id, name: p.name, bot: true, text: p.line.slice(0, 200), ts: Date.now() };
}

export function classroomSize(learners: number) {
  return Math.max(learners, 0) + BOT_NAMES.length;
}

export type Question = Extract<LiveState, { kind: "open" | "quiz" }>;
export function isQuestion(s: LiveState): s is Question {
  return (s.kind === "open" || s.kind === "quiz") && s.phase === "question";
}

export function roundKey(s: Question) {
  return s.activity.id + ":" + s.startedAt;
}

export function eligible(s: LiveState, key: string, now: number): s is Question {
  return isQuestion(s) && !s.assistantClaimed && key === roundKey(s) &&
    now >= s.startedAt + WAIT_MS && now < s.startedAt + s.activity.duration_sec * 1000;
}

export function botMessage(key: string, index: number, text: string, ts: number): ChatMsg {
  const name = BOT_NAMES[Number.isSafeInteger(index) && index >= 0 ? index % BOT_NAMES.length : 0];
  return { id: "qa:" + key, name, text, ts, bot: true };
}

// The current host must have observed the entire round. Never infer silence from a reconnect.
export class QuietRound {
  private watching = "";
  start(s: LiveState) {
    this.watching = isQuestion(s) ? roundKey(s) : "";
  }
  stop() { this.watching = ""; }

  // Allow a brief margin for the last learner packet. Recheck after awaiting the server.
  schedule(
    allowed: () => boolean,
    request: () => Promise<string | null>,
    publish: (text: string) => Promise<void>,
  ) {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || !allowed()) return;
      try {
        const text = await request();
        if (cancelled || !text || !allowed()) return;
        this.stop();
        await publish(text);
      } catch (e) { console.error("助教未发送", e); }
    }, WAIT_MS + 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }
  observe(identity: string | undefined, text: unknown, key?: string) {
    if (identity && identity !== "host" && typeof text === "string" && text.trim() &&
        (key === undefined || key === this.watching)) this.stop();
  }
  canSend(s: LiveState, key: string, now: number) {
    return !!key && this.watching === key && eligible(s, key, now);
  }
}
