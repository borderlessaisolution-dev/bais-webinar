import { NextResponse } from "next/server";
import { inRehearsal } from "@/lib/rehearsal";
import { commerce } from "@/lib/commerce";
import { store } from "@/lib/store";

/** 学员刚进来 / 重新连线 / 定时校对时，拿目前的互动状态 + 投影片 + 报名弹窗开关 */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  const s = store();
  const [rehearsal, state, slide, offer] = await Promise.all([inRehearsal(slug).catch(() => false), s.getState(slug), s.getSlide(slug), commerce().getOffer(slug)]);
  return NextResponse.json({ rehearsal, state, slide, offer, now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
