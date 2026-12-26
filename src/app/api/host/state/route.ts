import { NextResponse } from "next/server";
import { bad, isHost, pushToRoom, toPublic } from "@/lib/server";
import { store } from "@/lib/store";
import { eligible, QA_SECONDS } from "@/lib/qa";
import { discussionLine } from "@/lib/discussion";
import type { LiveState } from "@/lib/types";

/**
 * 老师控制台的动作：start / refresh / close / reveal / leaderboard / idle / reset
 * 回传新的 state，老师端再通过 LiveKit data channel 广播给所有学员。
 */
export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const slug = String(b.slug ?? "");
  const action = String(b.action ?? "");
  const s = store();
  const cur = await s.getState(slug);
  const v = Math.max(Date.now(), cur.v + 1);
  if (action === "assistant") {
    const skip = () => NextResponse.json({ text: null });
    if (slug !== "lansidai" || !eligible(cur, b.key, Date.now())) return skip();
    const act = await s.getActivity(cur.activity.id);
    if (!act || act.webinar_slug !== slug) return skip();
    const text = discussionLine(cur, act);
    if (!text || !eligible(cur, b.key, Date.now())) return skip();
    if (cur.kind === "quiz" && await s.answeredSince(slug, act.id, cur.startedAt)) return skip();
    if (!await s.claimAssistant(slug, cur)) return skip();
    // A learner can submit while the claim is in flight.
    if (cur.kind === "quiz" && await s.answeredSince(slug, act.id, cur.startedAt)) return skip();
    if (!eligible(cur, b.key, Date.now())) return skip();
    return NextResponse.json({ text });
  }
  if (b.expectedStart !== undefined && (!("startedAt" in cur) || cur.startedAt !== b.expectedStart))
    return NextResponse.json({ state: cur, answered: 0, now: Date.now() });
  let next: LiveState = cur;
  let answered = 0;

  if (action === "start") {
    const act = await s.getActivity(String(b.activityId));
    if (!act || act.webinar_slug !== slug) return bad("找不到题目", 404);
    const activity = toPublic(act);
    if (slug === "lansidai" && act.type !== "poll") activity.duration_sec = QA_SECONDS;
    const start = Math.max(v, Date.now(), "startedAt" in cur ? cur.startedAt + 1 : 0);
    const zeros = act.options.map(() => 0);
    next =
      act.type === "open"
        ? { kind: "open", v: start, activity, startedAt: start, phase: "question", explanation: null }
        : act.type === "poll"
        ? { kind: "poll", v: start, activity, startedAt: start, closed: false, counts: zeros }
        : {
            kind: "quiz",
            v: start,
            activity,
            startedAt: start,
            phase: "question",
            correctIndex: null,
            counts: zeros,
          };
  } else if (cur.kind === "open" && (action === "refresh" || action === "close" || action === "reveal")) {
    // 学员在聊天室回答，计时结束或老师提前公布。
    if (action !== "reveal") return NextResponse.json({ state: cur, answered, now: Date.now() });
    const act = await s.getActivity(cur.activity.id);
    next = { ...cur, v, phase: "reveal", explanation: act?.explanation ?? null };
  } else if (action === "refresh" || action === "close" || action === "reveal") {
    if (cur.kind !== "poll" && cur.kind !== "quiz") return NextResponse.json({ state: cur, answered, now: Date.now() });
    const counts = await s.counts(cur.activity.id, cur.activity.options.length);
    answered = counts.reduce((a, c) => a + c, 0);
    if (cur.kind === "poll") {
      const closing = !cur.closed && action === "close";
      const act = closing ? await s.getActivity(cur.activity.id) : null;
      next = { ...cur, v, counts, closed: cur.closed || action === "close", ...(closing ? { explanation: act?.explanation ?? null } : {}) };
    } else if (action === "reveal") {
      const act = await s.getActivity(cur.activity.id);
      next = { ...cur, v, counts, phase: "reveal", correctIndex: act?.correct_index ?? null, explanation: act?.explanation ?? null };
    } else {
      // quiz 进行中：票数只给老师看，不广播（避免学员跟风）
      return NextResponse.json({ state: cur, answered, hostCounts: counts, now: Date.now() });
    }
  } else if (action === "leaderboard") {
    next = { kind: "leaderboard", v, top: await s.leaderboard(slug, 10) };
  } else if (action === "idle") {
    next = { kind: "idle", v };
  } else if (action === "reset") {
    await s.resetResponses(slug);
    next = { kind: "idle", v };
  } else {
    return bad("未知动作");
  }

  await s.setState(slug, next);
  // 服务器直接推给全部学员（不靠老师浏览器的连线）
  const pushed = await pushToRoom(slug, "state", next);
  return NextResponse.json({ state: next, answered, now: Date.now(), pushed });
}
