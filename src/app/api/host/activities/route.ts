import { NextResponse } from "next/server";
import { QA_SECONDS } from "@/lib/qa";
import { sampleActivities } from "@/lib/samples";
import { bad, isHost } from "@/lib/server";
import { store } from "@/lib/store";


export async function GET(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  const s = store();
  let list = await s.listActivities(slug);
  if (list.length === 0) {
    for (const a of sampleActivities(slug)) await s.upsertActivity(a);
    list = await s.listActivities(slug);
  }
  if (slug === "lansidai") list = list.map(a => a.type === "poll" ? a : { ...a, duration_sec: QA_SECONDS });
  return NextResponse.json({ activities: list });
}

export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const type = b.type === "quiz" ? "quiz" : b.type === "open" ? "open" : "poll";
  const options = (Array.isArray(b.options) ? b.options : [])
    .map((o: unknown) => String(o).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 5);
  const question = String(b.question ?? "").trim().slice(0, 200);
  if (!question) return bad("请填写题目");
  if (type !== "open" && options.length < 2) return bad("至少要 2 个选项");
  const ci = Number(b.correct_index);
  if (type === "quiz" && !(ci >= 0 && ci < options.length)) return bad("请选正确答案");

  const a = await store().upsertActivity({
    ...(b.id ? { id: String(b.id) } : {}),
    webinar_slug: String(b.slug),
    type,
    question,
    options: type === "open" ? [] : options,
    correct_index: type === "quiz" ? ci : null,
    explanation: b.explanation ? String(b.explanation).trim().slice(0, 1000) || null : null,
    day: b.day ? String(b.day).slice(0, 20) : null,
    duration_sec: b.slug === "lansidai" && type !== "poll" ? QA_SECONDS : Math.min(120, Math.max(5, Number(b.duration_sec) || 30)),
    sort: Number(b.sort) || Date.now() % 1e9,
  });
  return NextResponse.json({ activity: a });
}

export async function DELETE(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const id = new URL(req.url).searchParams.get("id");
  if (id) await store().deleteActivity(id);
  return NextResponse.json({ ok: true });
}
