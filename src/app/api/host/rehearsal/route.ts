import { NextResponse } from "next/server";
import { bad, isHost, pushToRoom } from "@/lib/server";
import { clearRehearsal } from "@/lib/rehearsal";

export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限",401);
  const b = await req.json().catch(() => ({}));
  if (b.slug !== "lansidai" || b.clear !== true) return bad("无效请求");
  await clearRehearsal();
  await pushToRoom("lansidai","practice-ended",{ clear:true });
  return NextResponse.json({ rehearsal:false });
}
