import { NextResponse } from "next/server";
import { bad, isHost } from "@/lib/server";
import { CHUNK, MAX_CHUNK, getRec, putChunk, updateRec } from "@/lib/recording";

/**
 * 老师浏览器送来一段录影（≤ 4MB），接力送进 Google Drive。
 * ?id=录影编号&offset=这段从第几个 byte 开始&final=1（最后一段）
 * 回传 received：Drive 已经收到的 byte 数，浏览器从这里继续送。
 */
export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const u = new URL(req.url);
  const rec = await getRec(u.searchParams.get("id") ?? "");
  if (!rec) return bad("找不到这个录影", 404);
  if (rec.status === "done") return NextResponse.json({ received: rec.bytes, done: true, link: rec.link });
  const offset = Number(u.searchParams.get("offset"));
  const final = u.searchParams.get("final") === "1";
  const data = new Uint8Array(await req.arrayBuffer());
  if (!Number.isFinite(offset) || offset < 0) return bad("offset 不对");
  if (data.length > MAX_CHUNK) return bad("这一段太大");
  if (!final && data.length % CHUNK !== 0) return bad("这一段大小要是 256KB 的倍数");
  try {
    const r = await putChunk(rec.session_uri, offset, data, final ? offset + data.length : null);
    if (r.done) {
      await updateRec(rec.id, { status: "done", bytes: r.received, drive_file_id: r.fileId ?? null, link: r.link ?? null, ended_at: new Date().toISOString() });
    } else if (r.received > rec.bytes) {
      await updateRec(rec.id, { bytes: r.received });
    }
    return NextResponse.json(r);
  } catch (e) {
    return bad((e as Error).message, 502);
  }
}
