import { after, NextResponse } from "next/server";
import { getWebinar } from "@/lib/config";
import { bad, isHost, pushToRoom } from "@/lib/server";
import { store } from "@/lib/store";
import type { SlideState } from "@/lib/types";

import { slidePrompt, runSlidePrompt } from "@/lib/slide-prompts";

export const maxDuration = 60;

/** 老师换投影片：存起来（迟到的学员也同步）+ 服务器推给全部学员 */
export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  const deck = b.deck == null ? null : w.decks.find((d) => d.key === b.deck);
  if (b.deck != null && !deck) return bad("找不到这份投影片");
  const index = deck ? Math.max(0, Math.min(deck.count - 1, Number(b.index) || 0)) : 0;
  const v = Number(b.v) || Date.now();
  const slide: SlideState = { deck: deck?.key ?? null, index, v };

  const s = store();
  const cur = await s.getSlide(w.slug);
  if (cur.v >= v) return NextResponse.json({ slide: cur }); // 比较旧的请求，不理
  if (cur.prompts && Date.now() - cur.prompts.at < 2 * 3600_000) slide.prompts = cur.prompts;
  await s.setSlide(w.slug, slide);
  await pushToRoom(w.slug, "slide", slide);
  if (w.slug === "lansidai" && slidePrompt(slide)) {
    after(async () => {
      try {
        await runSlidePrompt(s, slide, pushToRoom);
      } catch (e) {
        console.error("Slide discussion unavailable", e);
      }
    });
  }
  return NextResponse.json({ slide });
}
