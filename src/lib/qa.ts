import type { Activity, ChatMsg, LiveState } from "./types";

export const QA_SECONDS = 30;
export const WAIT_MS = 10_000;
export const BOT_NAMES = [
  "小蓝", "小茉", "小葵", "小橙", "小岚", "小星", "小竹", "小桃", "小禾", "小雨",
  "小晴", "小满", "小柚", "小菲", "小雪", "小安", "小鹿", "小萤", "小夏", "小月",
  "小梅", "小羽", "小梨", "小朵", "小荷", "小米", "小溪", "小麦", "小铃", "小贝",
] as const;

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

// Never invent an answer or use a bank entry edited to a different question mid-round.
export function example(s: Question, a: Activity | null): string | null {
  if (!a || a.id !== s.activity.id || a.type !== s.kind || a.question !== s.activity.question) return null;
  if (s.kind === "quiz") {
    if (a.correct_index == null || JSON.stringify(a.options) !== JSON.stringify(s.activity.options)) return null;
    const choice = a.options[a.correct_index]?.trim();
    return choice ? "我选「" + choice + "」。" : null;
  }
  const text = a.explanation?.replace(/^\s*(?:参考答案|答案|讲解)\s*[:：]\s*/, "").trim();
  const sentence = text?.split(/(?<=[。！？])|\n/)[0]?.trim();
  if (!sentence) return null;
  return sentence.length <= 200 ? sentence : sentence.slice(0, 199) + "…";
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
