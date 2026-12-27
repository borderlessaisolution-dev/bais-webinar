import { createHash } from "node:crypto";
import { db, store } from "@/lib/store";
import { sampleActivities } from "@/lib/samples";
import type { Activity } from "@/lib/types";

const slug = "lansidai";
const target = sampleActivities(slug).filter(a => a.day === "day2");
const allowed = () => process.env.VERCEL_ENV === "production" &&
  Date.now() > Date.parse("2026-12-27T18:15:00+08:00") && Date.now() < Date.parse("2026-12-27T19:15:00+08:00");
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "same-origin" };

export async function GET(request: Request) {
  if (!allowed() || !request.url) return new Response(null,{status:404});
  return new Response(`<!doctype html><meta charset="utf-8"><title>蓝丝带 DAY 2</title>
    <h1>蓝丝带 DAY 2 · 更新五题并回读 · 核对版</h1>
    <form method="post"><input aria-label="单次操作码" type="password" name="code" required autocomplete="off">
    <button>更新 DAY 2 题库</button></form>`,
    {headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
}

function matches(rows:Activity[]) {
  return rows.length === target.length && target.every((item,i) => {
    const {day,sort,webinar_slug,question,type,options,correct_index,duration_sec,explanation} = rows[i];
    return day === item.day && sort === item.sort && webinar_slug === slug && question === item.question &&
      type === item.type && JSON.stringify(options) === JSON.stringify(item.options) &&
      correct_index === item.correct_index && duration_sec === item.duration_sec && explanation === item.explanation;
  });
}

export async function POST(request: Request) {
  if (!allowed() || request.headers.get("origin") !== "https://bais-webinar.vercel.app") return Response.json({error:"request did not pass validation"},{status:403});
  const code = String((await request.formData()).get("code") ?? "");
  if (createHash("sha256").update(code).digest("hex") !== "c9da0fbfd5b685643bf4c82ebfc2b5f6c52df0012848c4555ebf705f5273318c") return Response.json({error:"request did not pass validation"},{status:403});
  const sql = db();
  const report = (result:unknown) => Response.json(result,{headers});
  if (!sql) return report({error:"database unavailable"});
  const s = store();
  const before = await s.listActivities(slug);
  const existing = before.filter(a => a.day === "day2");
  const previous = before.filter(a => a.day !== "day2");
  if (!matches(existing)) {
    const live = await s.getState(slug);
    if ("activity" in live && existing.some(a=>a.id === live.activity.id) &&
      (live.kind === "poll" ? !live.closed : live.phase === "question")) return report({error:"question active"});
    if (existing.length !== 5) return report({error:"unexpected size",days:before.map(a=>[a.day,a.sort,a.question])});
    const answers = await sql.from("responses").select("activity_id",{head:true,count:"exact"}).in("activity_id",existing.map(a=>a.id));
    if (answers.error || answers.count !== 0) return report({error:"responses present",count:answers.count});
    const rows = target.map((a,i)=>({...a,id:existing[i].id}));
    const result = await sql.from("activities").upsert(rows,{onConflict:"id"});
    if (result.error) return report({error:"write failed",reason:result.error.code});
  }
  const after = await s.listActivities(slug);
  const current = after.filter(a => a.day === "day2");
  return report({
    verified:matches(current),
    otherRowsUnchanged:JSON.stringify(previous) === JSON.stringify(after.filter(a => a.day !== "day2")),
    items:current.map(a=>[a.sort,a.question,a.options,a.type,a.correct_index,a.duration_sec,a.explanation]),
  });
}
