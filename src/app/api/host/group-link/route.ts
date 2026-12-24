import { NextResponse } from "next/server";
import { getWebinar } from "@/lib/config";
import { bad, groupCode, isHost, normGroup } from "@/lib/server";

/** 老师端产生团体免注册入场链接（例如 JB） */
export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  const group = normGroup(String(b.group ?? ""));
  if (!group) return bad("请填团体名称（英文或数字，例如 JB）");
  return NextResponse.json({ group, path: `/live/${w.slug}?g=${encodeURIComponent(groupCode(w.slug, group))}` });
}
