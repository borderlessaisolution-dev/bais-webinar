import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { WEBINARS, type Content } from "./config";
import { store } from "./store";

export const contentTag = (slug: string) => `content-${slug}`;

/** 页面内容 = config 预设 + 老师控制台改过的部分 */
export async function getContent(slug: string): Promise<Content> {
  "use cache";
  cacheTag(contentTag(slug));
  cacheLife("days");
  const base = WEBINARS[slug]?.content;
  if (!base) throw new Error("unknown webinar " + slug);
  const saved = await store()
    .getContent(slug)
    .catch(() => null);
  return mergeContent(base, saved);
}

export function mergeContent(base: Content, saved: Partial<Content> | null): Content {
  if (!saved || typeof saved !== "object") return base;
  const out = { ...base, ...saved } as Content;
  if (!Array.isArray(out.days) || out.days.length === 0) out.days = base.days;
  if (!Array.isArray(out.gains)) out.gains = base.gains;
  if (!Array.isArray(out.features)) out.features = base.features;
  if (!Array.isArray(out.titleLines)) out.titleLines = base.titleLines;
  if (!Array.isArray(out.audience)) out.audience = base.audience;
  out.speaker = { ...base.speaker, ...(saved.speaker ?? {}) };
  return out;
}

/** 后台送来的内容：清洗后才存 */
export function sanitizeContent(base: Content, input: unknown): Content {
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max = 200, d = "") => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : d);
  const strs = (v: unknown, max = 200, d: string[] = []) =>
    Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, 20) : d;
  const days = Array.isArray(i.days)
    ? (i.days as Record<string, unknown>[]).slice(0, 7).map((d, n) => {
        const start = new Date(str(d.start, 40));
        const end = new Date(str(d.end, 40));
        if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) throw new Error(`第 ${n + 1} 晚的时间不对`);
        return {
          key: `day${n + 1}`,
          label: str(d.label, 20, `DAY ${n + 1}`),
          theme: str(d.theme, 60),
          start: start.toISOString(),
          end: end.toISOString(),
          agenda: Array.isArray(d.agenda)
            ? (d.agenda as Record<string, unknown>[])
                .map((a) => ({ time: str(a.time, 20), text: str(a.text, 120) }))
                .filter((a) => a.text)
                .slice(0, 20)
            : [],
        };
      })
    : base.days;
  if (days.length === 0) throw new Error("至少要有一晚课程");
  const icons = ["book", "store", "chat", "video", "live", "moon", "users", "award"];
  const gains = Array.isArray(i.gains)
    ? (i.gains as Record<string, unknown>[]).slice(0, 8).map((g, n) => ({
        icon: (icons.includes(String(g.icon)) ? g.icon : base.gains[n]?.icon ?? "book") as Content["gains"][number]["icon"],
        title: str(g.title, 40),
        text: str(g.text, 160),
      }))
    : base.gains;
  const sp = (i.speaker ?? {}) as Record<string, unknown>;
  return {
    eventName: str(i.eventName, 120, base.eventName),
    titleLines: strs(i.titleLines, 40, base.titleLines),
    subtitle: str(i.subtitle, 120, base.subtitle),
    slogan: str(i.slogan, 120, base.slogan),
    audience: strs(i.audience, 40, base.audience),
    timeNote: str(i.timeNote, 40, base.timeNote),
    agendaTitle: str(i.agendaTitle, 60, base.agendaTitle),
    days,
    gains,
    features: strs(i.features, 60, base.features),
    speaker: {
      name: str(sp.name, 60, base.speaker.name),
      roles: strs(sp.roles, 80, base.speaker.roles),
      photo: str(sp.photo, 300) || base.speaker.photo,
    },
  };
}
