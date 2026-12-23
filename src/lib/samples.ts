import type { Activity } from "./types";

type Q = Omit<Activity, "id" | "webinar_slug">;

/** 蓝丝带 Preview Class 课堂 Q&A（题库是空的时候自动放进去；老师可在控制台改 / 删） */
const DAY1: Q[] = [
  {
    type: "open",
    day: "day1",
    question: "为什么有些妈妈生完孩子后，体重已经恢复到怀孕前，但是身材却回不到以前呢？",
    options: [],
    correct_index: null,
    duration_sec: 60,
    sort: 101,
    explanation:
      "参考答案：因为体重恢复，并不代表腹部肌肉功能、骨盆稳定性及整体体态已经恢复。所以产后康复和单纯的减肥是不一样的。",
  },
  {
    type: "quiz",
    day: "day1",
    question: "没有生过孩子的女性，也会有骨盆及体态问题吗？",
    options: ["会", "不会"],
    correct_index: 0,
    duration_sec: 15,
    sort: 102,
    explanation:
      "讲解：长期久坐、翘脚、站姿习惯及肌肉力量不平衡，都可能影响我们的体态。所以骨盆及体态管理并不只是针对产后妈妈。",
  },
  {
    type: "quiz",
    day: "day1",
    question: "产后妈妈的肚子一直收不回去，一定是因为脂肪太多吗？",
    options: ["脂肪堆积", "腹直肌分离", "核心肌肉功能减弱", "骨盆及体态变化", "以上都有可能"],
    correct_index: 4,
    duration_sec: 20,
    sort: 103,
    explanation: "讲解：所以我们不能一看到顾客肚子大，就马上推荐瘦身项目，而是要先了解她身体的实际情况。",
  },
  {
    type: "quiz",
    day: "day1",
    question: "只有顺产的妈妈才会出现盆底肌问题，剖腹产的妈妈不会，对吗？",
    options: ["对", "不对"],
    correct_index: 1,
    duration_sec: 15,
    sort: 104,
    explanation:
      "讲解：在怀孕期间，随着宝宝逐渐长大，盆底肌也会承受额外的压力。所以无论是顺产还是剖腹产，都需要关注盆底肌功能及产后身体恢复。",
  },
  {
    type: "open",
    day: "day1",
    question: "如果你现在的美容院有100位女性顾客，你觉得当中有多少位有产后康复、骨盆体态管理或女性健康保养的需求呢？",
    options: [],
    correct_index: null,
    duration_sec: 60,
    sort: 105,
    explanation:
      "讲解：其实我们不一定要一直往外面开发新顾客，很多潜在的需求就在我们现有的顾客身上。\n\n当我们拥有更多专业知识和技术，就能够更全面地了解顾客的需求，在自身专业资质范围内提供更多元化的服务，同时也为门店创造新的业绩增长机会。",
  },
];

const DAY2: Q[] = [
  ["只有生过孩子的女性才需要关注私密健康吗？", "答案：不是，不同年龄阶段的女性都有不同的健康与保养需求。"],
  ["女性常见的私密健康困扰有哪些？", "答案：异味、瘙痒、异常分泌物、干涩、漏尿、松弛感及盆腔不适。"],
  ["为什么有些女性在咳嗽、打喷嚏或大笑时会漏尿？", "答案：可能与盆底肌及尿道支撑功能减弱有关。"],
  ["私密部位是不是洗得越多就越健康？", "答案：不是，过度清洁反而可能破坏正常菌群平衡。"],
  ["美容院加入女性健康与私密保养项目，可以带来什么优势？", "答案：增加服务项目、提升顾客黏性、增加顾客回流及门店业绩机会。"],
].map(([question, explanation], i) => ({
  type: "open" as const,
  day: "day2",
  question,
  options: [],
  correct_index: null,
  duration_sec: 60,
  sort: 201 + i,
  explanation,
}));

export function sampleActivities(slug: string): Omit<Activity, "id">[] {
  return [...DAY1, ...DAY2].map((q) => ({ ...q, webinar_slug: slug }));
}
