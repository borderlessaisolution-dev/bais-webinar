import "server-only";
import type { Activity } from "./types";
import type { Question } from "./qa";

export function discussionLine(s: Question, a: Activity | null): string | null {
  if (s.phase !== "question" || !a || a.webinar_slug !== "lansidai" ||
      a.id !== s.activity.id || a.type !== s.kind || a.question !== s.activity.question ||
      JSON.stringify(a.options) !== JSON.stringify(s.activity.options)) return null;
  if (s.kind === "quiz") {
    if (a.correct_index == null) return null;
    const choice = a.options[a.correct_index]?.trim();
    if (!choice) return null;
    const reply = `我选「${choice}」。`;
    return reply.length <= 200 && !/[?？]/.test(choice) ? reply : `我选第 ${a.correct_index + 1} 项。`;
  }

  const answer = a.explanation?.trim().replace(/^(?:参考答案|答案|讲解)\s*[:：]\s*/, "")
    .split(/[\r\n]|(?<=[。！？!?])/u, 1)[0].trim();
  return answer && answer.length <= 200 && !/[?？]/.test(answer) ? answer : null;
}
