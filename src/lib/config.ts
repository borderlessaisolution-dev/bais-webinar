// 每一期 Preview Class 的设定。
// - 「页面内容」（标题、两晚日期、课程流程、卡片…）这里是预设值，上线后可在老师控制台「📄 页面内容」直接改。
// - 加新的一期（002、003…）：在 WEBINARS 多加一个 key（例如 "lansidai-002"），
//   再把 ALIASES 的 lansidai 指向它。旧一期的资料不会被覆盖，可用 /host/lansidai-001 查看。

export type IconName = "book" | "store" | "chat" | "video" | "live" | "moon" | "users" | "award";

export type DaySession = {
  key: string; // day1 / day2
  label: string; // DAY 1
  theme: string; // 产后修复
  start: string; // ISO，含时区
  end: string;
  agenda: { time: string; text: string }[];
};

export type Content = {
  eventName: string;
  titleLines: string[];
  subtitle: string;
  slogan: string;
  audience: string[];
  timeNote: string;
  agendaTitle: string;
  days: DaySession[];
  gains: { icon: IconName; title: string; text: string }[];
  features: string[];
  speaker: { name: string; roles: string[]; photo?: string };
};

export type Deck = { key: string; label: string; dir: string; count: number };

export function slideUrl(d: Deck, index: number) {
  return `${d.dir}/${String(index + 1).padStart(2, "0")}.webp`;
}

export type WebinarConfig = {
  slug: string;
  brand: string;
  cohort: string;
  priceLabel: string;
  content: Content;
  occupations: string[];
  interests: string[];
  /** 报名成功后加入的 WhatsApp 群组（001 子群，不是整个 Community） */
  groupName: string;
  groupLink: string;
  /** 客服咨询 WhatsApp（国际格式，不含 +） */
  consultPhone: string;
  consultDisplay: string;
  posters: { desktop: string; mobile: string; og: string };
  theme: { primary: string; primaryDark: string; accent: string };
  /** 直播投影片（PPT 转成的图片，放在 public/ 底下） */
  decks: Deck[];
  /** 直播最后推的正式课程 */
  offer: {
    title: string;
    subtitle: string;
    bullets: string[];
    /** 以「分」为单位：RM 298 = 29800 */
    priceCents: number;
    compareAtCents?: number;
    currency: "MYR";
    badge?: string;
    note?: string;
  };
};

const agenda = (topic: string, analysis: string) => [
  { time: "00–05", text: "欢迎 & 课程目标" },
  { time: "05–20", text: `${topic}核心知识` },
  { time: "20–35", text: analysis },
  { time: "35–45", text: "案例分享及门店应用" },
  { time: "45–50", text: "互动抢答 & Live Q&A" },
  { time: "50–60", text: "正式课程介绍 & 学习方向" },
];

export const WEBINARS: Record<string, WebinarConfig> = {
  lansidai: {
    slug: "lansidai",
    brand: "蓝丝带 Lansidai",
    cohort: "Preview Class 001",
    priceLabel: "免费参加",
    content: {
      eventName: "蓝丝带 Lansidai — Webinar Preview Class 001",
      titleLines: ["女性健康管理", "两大核心技术"],
      subtitle: "美业从业者 · 免费线上预览课",
      slogan: "给门店多一个专业项目♡",
      audience: ["美容院老板", "美容师", "产康从业者"],
      timeNote: "MY / SG 时间",
      agendaTitle: "两晚课程安排｜每晚60分钟",
      days: [
        {
          key: "day1",
          label: "DAY 1",
          theme: "产后修复",
          start: "2026-12-26T20:30:00+08:00",
          end: "2026-12-26T21:30:00+08:00",
          agenda: agenda("产后修复", "专业评估思路与技术解析"),
        },
        {
          key: "day2",
          label: "DAY 2",
          theme: "女性生殖健康",
          start: "2026-12-27T20:30:00+08:00",
          end: "2026-12-27T21:30:00+08:00",
          agenda: agenda("女性生殖健康", "专业知识与服务方向解析"),
        },
      ],
      gains: [
        { icon: "book", title: "两大核心技术解析", text: "深入认识产后修复及女性生殖健康相关专业知识。" },
        { icon: "store", title: "门店项目应用", text: "了解女性健康项目的服务定位及门店发展方向。" },
        { icon: "chat", title: "现场互动答疑", text: "线上投票、互动抢答，Jessie 老师现场解答学习疑问。" },
      ],
      features: ["免费线上直播", "两晚专业知识分享", "导师互动答疑", "了解正式培训课程"],
      speaker: {
        name: "Jessie Teh",
        roles: ["马来西亚蓝丝带联合创办人", "蓝丝带女性健康导师", "JI Osteoriental创办人"],
        photo: "/speakers/jessie.jpg",
      },
    },
    occupations: ["美容院老板", "美容师", "产康从业者", "工作室老板", "其他"],
    interests: ["产后修复", "女性生殖健康", "拓展门店服务项目", "了解专业培训课程", "其他"],
    groupName: "【蓝丝带】Preview Class 001",
    groupLink: process.env.NEXT_PUBLIC_GROUP_LINK_LANSIDAI || "https://chat.whatsapp.com/JbpyZaG5dkFDY3bi8oYLea",
    consultPhone: "60193907381",
    consultDisplay: "019 390 7381",
    posters: {
      desktop: "/posters/pc001-desktop",
      mobile: "/posters/pc001-mobile",
      og: "/posters/pc001-og.jpg",
    },
    theme: { primary: "#6b2fa0", primaryDark: "#3b1366", accent: "#c9a46b" },
    decks: [
      { key: "day1", label: "DAY 1 · 骨龄产后康复", dir: "/slides/lansidai/day1", count: 17 },
      { key: "day2", label: "DAY 2 · 女性生殖健康与私密护理", dir: "/slides/lansidai/day2", count: 17 },
    ],
    offer: {
      title: "蓝丝带女性健康管理 · 正式培训课程",
      subtitle: "从评估到实操，学会能直接用在门店的女性健康项目。",
      bullets: [
        "产后修复评估与实操流程",
        "女性生殖健康管理服务方向",
        "真人案例示范 + 导师现场纠正",
        "结业证书 + 课后学员群支持",
      ],
      priceCents: 29800,
      compareAtCents: 59800,
      currency: "MYR",
      badge: "Preview Class 学员专属价",
      note: "付款后名额才算锁定；没付款的名额 35 分钟后自动释放。",
    },
  },
};

/** 公开网址 → 实际的那一期。lansidai-001 永远指向第一期的资料。 */
export const ALIASES: Record<string, string> = {
  "lansidai-001": "lansidai",
};

export const DEFAULT_SLUG = "lansidai";

export function getWebinar(slug: string): WebinarConfig | null {
  return WEBINARS[ALIASES[slug] ?? slug] ?? null;
}

/** 所有可用网址（静态生成用） */
export function allSlugs() {
  return [...Object.keys(WEBINARS), ...Object.keys(ALIASES)];
}

/** 根据现在时间：下一晚 / 正在进行 / 全部结束 */
export function scheduleStatus(days: DaySession[], now = Date.now()) {
  for (const d of days) {
    const s = new Date(d.start).getTime();
    const e = new Date(d.end).getTime();
    if (now < s) return { phase: "upcoming" as const, day: d };
    if (now <= e) return { phase: "live" as const, day: d };
  }
  return { phase: "ended" as const, day: days[days.length - 1] };
}

/** 出席记录用：现在属于哪一晚（开课前 2 小时到结束后 2 小时） */
export function currentDayKey(days: DaySession[], now = Date.now()) {
  const pad = 2 * 3600 * 1000;
  const d = days.find((x) => now >= new Date(x.start).getTime() - pad && now <= new Date(x.end).getTime() + pad);
  return d?.key ?? "other";
}
