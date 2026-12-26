import "server-only";
import type { Activity } from "./types";
import type { Question } from "./qa";
import { sampleActivities } from "@/lib/samples";

// Match the actual seed, never a database position. Teachers can reorder or edit the bank.
const seeds = sampleActivities("lansidai");
const lines: Record<number, readonly string[]> = {
  101: [
    "我猜跟体态也有关系咯。体重一样，为什么穿回那条 jeans 还是紧的？",
    "我会先想到肚子那边的肌肉。你们第一时间想到什么？",
    "如果顾客讲「我瘦回去了，裤头还是扣不到」，你们会先问她什么？",
  ],
  102: [
    "做 facial 一低头就一个钟。看到这题，你们想到哪一个日常动作？",
    "老师，等下可以拿整天坐 office 的人来举例吗？",
    "这题你们凭直觉就选好了，还是有犹豫一下？先点选项咯～",
  ],
  103: [
    "这题有点难选叻。你们卡在哪两个选项中间？",
    "假设顾客一坐下来就讲「我要瘦肚子」，你们第一句会怎样接？",
    "老师，等下揭晓了，可以讲下最容易选错的是哪一个吗？",
  ],
  104: [
    "看到「只有」这两个字，我停了一下 😅 你们读到哪里有犹豫？",
    "如果要跟顾客解释你选的那个答案，你会怎样讲？",
    "这题先凭直觉选一个。老师等下可以用一个例子讲吗？",
  ],
  105: [
    "我会先从平时主动问过的顾客算起。你们估一百个里面有几个？",
    "先不算一百个啦，换成十个熟客，你们觉得有几个会想了解？",
    "如果只能问熟客一句，你会怎样问，才不会听起来像在卖配套？",
  ],
  201: [
    "我觉得没生过的女生也会想了解咯。你们会怎样跟她开口？",
    "我会先看她想了解什么。你们觉得要先问她有没有生过吗？",
    "如果年轻顾客问「这个跟我有关系咩」，你会怎样答她？",
  ],
  202: [
    "我先想到干涩。大家还想到什么？打一个词就好，不用讲自己的事。",
    "有时顾客只讲「有点不舒服」。你会怎样接，才不会让她尴尬？",
    "我想到的是漏尿。老师，顾客不好意思讲的时候，可以怎样问？",
  ],
  203: [
    "我猜跟盆底肌有关系。老师，可以用一个生活例子讲吗？",
    "打个喷嚏那么一下罢了，身体里面发生了什么啊？",
    "如果不用「盆底肌」这三个字，你们会怎样解释给顾客听？",
  ],
  204: [
    "我觉得洗多几次也未必比较好咯。你们会怎样跟顾客解释？",
    "顾客讲「洗多几次我才安心」，你会先问她什么？",
    "我会先问她平时怎样洗。你们会先问次数，还是用什么产品？",
  ],
  205: [
    "我想到的是回头客。你们觉得顾客愿意再来，最看重哪一点？",
    "如果明天就要跟熟客介绍这个项目，第一句你会怎样讲？",
    "我觉得最难是开口。你们比较想看老师示范开场，还是怎样接顾客的问题？",
  ],
};

// Earlier classes kept discussion questions in the database. Keep those replies
// for open rounds only. A timed quiz must not suggest a choice before the reveal.
const quizLines: Record<number, readonly string[]> = {
  ...lines,
  101: [
    "体重一样，为什么穿回那条 jeans 还是紧的？你们第一时间想到什么？",
    "我会先问她哪里感觉不一样。你们会怎样问？",
    lines[101][2],
  ],
  104: [
    "这题我读了两次 😅 你们最想听老师解释哪一段？",
    ...lines[104].slice(1),
  ],
  201: [
    "我会先听她想了解什么。你们会怎样开口？",
    "老师，等下可以示范一下，第一次跟顾客聊这个怎样讲比较自然吗？",
    lines[201][2],
  ],
  202: [
    "这题只点选项就好，不用讲自己的事。你们想先听老师解释哪一个词？",
    lines[202][1],
    "要聊这么私人的话题，你们会选当面聊还是用 WhatsApp？",
  ],
  203: [
    "老师，等下可以用个生活例子讲一下原因吗？",
    lines[203][1],
    "如果不用专业名词，你们会怎样解释给顾客听？",
  ],
  204: [
    "如果顾客只问「一天几次才够」，你会怎样接这句？",
    ...lines[204].slice(1),
  ],
};

const fallback = {
  open: [
    "这题你们先想到什么？打一个关键词就好。",
    "如果要用一句话讲给朋友听，你会怎样讲？",
    "这题哪一点最想听老师举例？",
  ],
  quiz: [
    "你们一看就选好了，还是有两个选项很像？",
    "先点你觉得最合理的那个咯。你是看哪个字来决定的？",
    "老师，揭晓后可以讲一下这题最容易混淆的地方吗？",
  ],
};

// One short turn. No scores, simulated customer stories or correct choices in chat.
export function discussionLine(s: Question, a: Activity | null): string | null {
  if (s.phase !== "question" || !a || a.webinar_slug !== "lansidai" ||
      a.id !== s.activity.id || a.type !== s.kind || a.question !== s.activity.question ||
      JSON.stringify(a.options) !== JSON.stringify(s.activity.options)) return null;
  if (s.kind === "quiz" && (a.correct_index == null || !a.options[a.correct_index]?.trim())) return null;

  const seed = seeds.find(q => q.question === a.question);
  const curated = seed && (s.kind === "open" && !a.options.length && a.correct_index == null
    ? lines[seed.sort]
    : s.kind === "quiz" && seed.type === "quiz" && seed.correct_index === a.correct_index &&
      JSON.stringify(seed.options) === JSON.stringify(a.options) ? quizLines[seed.sort] : undefined);
  const pool = curated || fallback[s.kind];
  return pool[s.startedAt % pool.length];
}
