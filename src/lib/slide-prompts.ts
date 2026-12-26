import "server-only";
import { BOT_NAMES } from "@/lib/qa";
import type { Store } from "./store";
import type { SlideState } from "./types";

// One-based page numbers, matched to the two Lansidai decks. Never prompt on sales pages.
const questions: Record<string, Record<number, string>> = {
  day1: {
    2: "你们今晚比较想听哪一块？打 1 看案例，打 2 听老师示范怎样跟顾客聊～",
    3: "你们做 facial 的时候，顾客会顺便问产后身材的事吗？有的话打个 1 👋",
    5: "看这三张图，你们第一眼注意到肚子，还是站姿？",
    7: "老师，前倾跟后倾我有点乱了 😅 看图要先看哪一条线啊？",
    9: "顾客讲「体重回去了，jeans 还是扣不到」，你们第一句会怎样接？",
    11: "老师，顺产跟剖腹产这两栏，哪一点最容易被忽略啊？",
    13: "如果店里只能先选一个方向，你们会选肩颈放松，还是体态管理？",
    15: "我会先问「肚子跟腰，哪一个比较影响你平时做事？」你们会怎样开口？",
  },
  day2: {
    3: "图上这几个名字，哪两个最容易搞混？打出来请老师指一下～",
    5: "老师，骨盆跟盆底肌差一个字，怎样跟顾客讲她会比较容易明白？",
    7: "这几种原因里，哪一项最想听老师举例？不用讲自己的情况哦。",
    9: "如果年轻顾客问「这个跟我有关系咩」，你们会怎样回答？",
    11: "聊到比较私人的话题，你们会怎样先问顾客方不方便聊？",
    13: "熟客来做 facial，你们觉得最难的是开口，还是接她的问题？",
    15: "老师，想请顾客先看医生，又怕吓到她，可以示范一句怎样讲吗？",
  },
};

export function slidePrompt(slide: SlideState) {
  const { deck, index, prompts } = slide;
  if (deck !== "day1" && deck !== "day2") return null;
  const page = index + 1;
  const key = deck + ":" + page;
  const line = questions[deck][page];
  if (!line || prompts?.pages.includes(key)) return null;
  const name = BOT_NAMES[(index + (deck === "day2" ? 13 : 0)) % BOT_NAMES.length];
  return { key, name, line };
}

export async function runSlidePrompt(
  s: Store, slide: SlideState, push: (slug: string, topic: string, payload: unknown) => Promise<boolean>,
) {
  const slug = "lansidai";
  const cue = slidePrompt(slide);
  if (!cue) return;
  const before = await s.getState(slug);
  if (before.kind !== "idle") return;
  await new Promise<void>(resolve => setTimeout(resolve, 15_000));
  const at = Date.now();
  if (slide.prompts && at - slide.prompts.at < 60_000) return;
  const current = await s.getState(slug);
  if (current.kind !== "idle" || current.v !== before.v) return;
  const prompts = { at, pages: [...(slide.prompts?.pages ?? []), cue.key] };
  // Compare-and-set against the exact stored slide, including the version and sent history.
  if (!await s.claimSlidePrompt(slug, slide, { ...slide, prompts })) return;
  const [latest, state] = await Promise.all([s.getSlide(slug), s.getState(slug)]);
  if (latest.v !== slide.v || latest.deck !== slide.deck || latest.index !== slide.index ||
      state.kind !== "idle" || state.v !== before.v) return;
  // Legacy clients render only text for packets sent by the room service.
  await push(slug, "chat", {
    id: "slide:" + slide.v, slideVersion: slide.v, bot: true, name: cue.name,
    line: cue.line, text: "【虚拟同学 · " + cue.name + "】" + cue.line, ts: at,
  });
}
