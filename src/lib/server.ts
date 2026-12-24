import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { AccessToken, DataPacket_Kind, RoomServiceClient } from "livekit-server-sdk";
import { NextResponse } from "next/server";
import type { Activity, PublicActivity } from "./types";

const SECRET = () => process.env.APP_SECRET || process.env.LIVEKIT_API_SECRET || "dev-secret";

/** 学员凭证：attendeeId.签名，防止别人冒名作答 */
export function signAttendee(id: string) {
  const sig = createHmac("sha256", SECRET()).update(id).digest("base64url").slice(0, 22);
  return `${id}.${sig}`;
}
export function verifyAttendee(pass: string | undefined | null): string | null {
  if (!pass) return null;
  const [id, sig] = pass.split(".");
  if (!id || !sig) return null;
  const good = signAttendee(id).split(".")[1];
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

/**
 * 团体免注册入场码（例如 JB 分校）：JB.签名。
 * 拿到链接的人只要填名字就能进教室，签名防止别人自己乱造团体名。
 */
export function normGroup(g: string) {
  return g.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}
export function groupCode(slug: string, group: string) {
  const g = normGroup(group);
  const sig = createHmac("sha256", SECRET()).update(`group:${slug}:${g}`).digest("base64url").slice(0, 10);
  return `${g}.${sig}`;
}
export function verifyGroup(slug: string, code: string | undefined | null): string | null {
  if (!code) return null;
  const g = normGroup(String(code).split(".")[0] ?? "");
  if (!g) return null;
  const want = Buffer.from(groupCode(slug, g));
  const got = Buffer.from(String(code));
  return want.length === got.length && timingSafeEqual(want, got) ? g : null;
}

export function isHost(req: Request) {
  const key = req.headers.get("x-host-key");
  // 正式环境一定要设 HOST_KEY；本地没设时用 host123
  const want = process.env.HOST_KEY || (process.env.NODE_ENV === "production" ? "" : "host123");
  if (!want) return false;
  return !!key && key === want;
}

export function roomName(slug: string) {
  return `webinar-${slug}`;
}

export async function livekitToken(opts: {
  slug: string;
  identity: string;
  name: string;
  host: boolean;
}) {
  const at = new AccessToken(
    process.env.LIVEKIT_API_KEY || "devkey",
    process.env.LIVEKIT_API_SECRET || "secret",
    { identity: opts.identity, name: opts.name, ttl: "6h" }
  );
  at.addGrant({
    room: roomName(opts.slug),
    roomJoin: true,
    canSubscribe: true,
    canPublish: opts.host, // 只有老师能开镜头/麦克风
    canPublishData: true, // 学员可打字、发表情
  });
  return {
    token: await at.toJwt(),
    url: process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880",
  };
}

/**
 * 由服务器直接把消息推给教室里所有人（不靠老师浏览器的连线）。
 * 老师网络不稳、开了两个控制台、或手机锁屏，学员一样收得到题目 / 投影片。
 */
export async function pushToRoom(slug: string, topic: string, payload: unknown) {
  const url = (process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880").replace(/^ws/, "http");
  const rs = new RoomServiceClient(url, process.env.LIVEKIT_API_KEY || "devkey", process.env.LIVEKIT_API_SECRET || "secret");
  const data = new TextEncoder().encode(JSON.stringify(payload));
  try {
    await Promise.race([
      rs.sendData(roomName(slug), data, DataPacket_Kind.RELIABLE, { topic }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3000)),
    ]);
    return true;
  } catch (e) {
    console.error("pushToRoom", topic, (e as Error).message);
    return false;
  }
}

export function toPublic(a: Activity): PublicActivity {
  return { id: a.id, type: a.type, question: a.question, options: a.options, duration_sec: a.duration_sec, day: a.day ?? null };
}

export function bad(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}
