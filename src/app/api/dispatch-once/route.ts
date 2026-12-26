import { createHash } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { roomName } from "@/lib/server";
import { db } from "@/lib/store";

export async function POST(req: Request) {
  const slug = "lansidai";
  const key = "notice-lansidai-20261226-assistant-2100";
  const fail = (error: string) => Response.json({ error }, { status: 403 });
  if (process.env.VERCEL_ENV !== "production" || Date.now() < Date.parse("2026-12-26T20:59:00+08:00") ||
      Date.now() > Date.parse("2026-12-26T21:16:00+08:00") ||
      createHash("sha256").update(req.headers.get("x-dispatch") || "").digest("hex") !== "936bab30f2e4f9a43eb883b607a9a5786ea4a7639c870c408d85766733b514f6") return fail("无效或已过期");
  const sql = db();
  const url = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  if (!sql || !url) return fail("服务未连接");
  const room = roomName(slug);
  const apiKey = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  const rs = new RoomServiceClient(url.replace(/^ws/, "http"), apiKey, secret);
  const people = await rs.listParticipants(room);
  if (!people.some(p => p.identity === "host") || !people.some(p => p.identity !== "host" && !p.identity.startsWith(key))) return fail("直播间尚未就绪");
  const { action } = await req.json();
  if (action === "reserve") {
    const claim = await sql.from("live_state").insert({ webinar_slug:key, state:{kind:"idle", v:Date.now(), status:"reserved"} });
    if (claim.error) return fail("已锁定，不重复发送");
    return Response.json({ id:key });
  }
  const used = await sql.from("live_state").select("webinar_slug").eq("webinar_slug",key).maybeSingle();
  if (action !== "connect" || used.data || used.error) return fail("无法重复发送");
  async function token(send:boolean) {
    const at = new AccessToken(apiKey, secret, {
      identity: key + (send ? "-assistant" : "-check"), name: send ? "直播小助手" : "接收核对", ttl: "2m"
    });
    at.addGrant({ room, roomJoin:true, canSubscribe:true, canPublish:false, canPublishData:send, hidden:!send });
    return at.toJwt();
  }
  return Response.json({ url, sender:await token(true), check:await token(false), id:key }, {headers:{"Cache-Control":"no-store"}});
}
