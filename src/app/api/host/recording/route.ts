import { NextResponse } from "next/server";
import { getWebinar } from "@/lib/config";
import { bad, isHost } from "@/lib/server";
import {
  authUrl,
  createRec,
  disconnectDrive,
  driveStatus,
  ensureFolder,
  getRec,
  listRecs,
  parentFolder,
  startUpload,
  toPublicRec,
  updateRec,
} from "@/lib/recording";

/** 录影状态：Drive 有没有连接 + 这场 webinar 的录影记录 */
export async function GET(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  const w = getWebinar(slug);
  if (!w) return bad("Webinar 不存在", 404);
  const [status, recordings] = await Promise.all([driveStatus(), listRecs(w.slug).catch(() => [])]);
  return NextResponse.json({ ...status, recordings, folder: `https://drive.google.com/drive/folders/${parentFolder()}` });
}

export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  const origin = new URL(req.url).origin;

  if (b.action === "connect-url") {
    const st = await driveStatus();
    if (!st.configured) return bad("还没设定 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET（Vercel 环境变量）", 400);
    return NextResponse.json({ url: authUrl(origin, w.slug) });
  }
  if (b.action === "disconnect") {
    await disconnectDrive();
    return NextResponse.json({ ok: true });
  }
  if (b.action === "start") {
    const st = await driveStatus();
    if (!st.connected) return bad("还没连接 Google Drive", 400);
    const mime = String(b.mime || "video/webm").split(";")[0];
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    const name = `${String(b.title || "录影").slice(0, 80)}.${ext}`;
    try {
      // 每一场 webinar 一个文件夹，例如「蓝丝带 Lansidai — Webinar Preview Class 001」
      const folder = await ensureFolder(parentFolder(), w.content.eventName || w.slug);
      const session = await startUpload(folder, name, mime);
      const rec = await createRec({
        webinar_slug: w.slug,
        day: b.day ? String(b.day) : null,
        name,
        folder_id: folder,
        session_uri: session,
        mime,
        started_at: new Date().toISOString(),
      });
      return NextResponse.json({ recording: toPublicRec(rec) });
    } catch (e) {
      return bad((e as Error).message, 502);
    }
  }
  if (b.action === "fail") {
    const rec = await getRec(String(b.id ?? ""));
    if (rec && rec.status === "recording") await updateRec(rec.id, { status: "failed", ended_at: new Date().toISOString() });
    return NextResponse.json({ ok: true });
  }
  return bad("不知道要做什么");
}
