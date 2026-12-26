import { after, NextResponse } from "next/server";
import { commerce } from "@/lib/commerce";
import { db, store } from "@/lib/store";
import { pushToRoom, roomName } from "@/lib/server";
import { RoomServiceClient } from "livekit-server-sdk";

// Single, fixed classroom notice, only for the ongoing session. No classroom state edits.
const receipt = "notice-lansidai-20261226-refresh-2054";
const inWindow = () => process.env.VERCEL_ENV === "production" &&
  Date.now() >= Date.parse("2026-12-26T20:54:00+08:00") && Date.now() < Date.parse("2026-12-26T21:03:00+08:00");
let done = false;
async function notifyOnce() {
  const sql = db();
  const url = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  if (!sql || !url || done || !inWindow()) return;
  const {data, error} = await sql.from("live_state").select("webinar_slug").eq("webinar_slug", receipt).maybeSingle();
  if (error || data) { done = !!data; return; }
  const room = new RoomServiceClient(url.replace(/^ws/, "http"), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
  const people = await room.listParticipants(roomName("lansidai"));
  if (!people.some(p => p.identity === "host") || !people.some(p => p.identity !== "host") || !inWindow()) return;
  // Only the successful insert can send. Never retry ambiguous delivery.
  const claim = await sql.from("live_state").insert({
    webinar_slug: receipt, state: { kind: "idle", v: Date.now(), status: "reserved" }
  });
  if (claim.error) return;
  done = true;
  const ok = await pushToRoom("lansidai", "chat", {
    id: receipt, text: "请大家刷新一次直播页面，就能看到完整课件。刷新后如果没声音，点一下开启声音。"
  });
  await sql.from("live_state").update({
    state: { kind: "idle", v: Date.now(), status: ok ? "accepted" : "unconfirmed" }
  }).eq("webinar_slug", receipt);
}

/** 学员刚进来 / 重新连线 / 定时校对时，拿目前的互动状态 + 投影片 + 报名弹窗开关 */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  const s = store();
  const [state, slide, offer] = await Promise.all([s.getState(slug), s.getSlide(slug), commerce().getOffer(slug)]);
  if (slug === "lansidai" && !done && inWindow()) after(notifyOnce);
  return NextResponse.json({ state, slide, offer, now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
