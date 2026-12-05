import { NextResponse } from "next/server";
import { getWebinar } from "@/lib/config";
import { classifySource } from "@/lib/attribution";
import { getContent } from "@/lib/content";
import { bad, signAttendee } from "@/lib/server";
import { normPhone, store } from "@/lib/store";

const s = (v: unknown, max: number) => (v == null || v === "" ? null : String(v).trim().slice(0, max) || null);

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  const content = await getContent(w.slug);

  const name = String(b.name ?? "").trim().slice(0, 60);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 120);
  const phone = normPhone(String(b.phone ?? ""));
  const country = b.country === "SG" ? "SG" : "MY";
  if (name.length < 2) return bad("请填写名字");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("Email 格式不对");
  if (phone.length < 9 || phone.length > 15) return bad("WhatsApp 号码不对");

  const occupation = String(b.occupation ?? "");
  if (!w.occupations.includes(occupation)) return bad("请选择您的职业");
  const interests = (Array.isArray(b.interests) ? b.interests : [])
    .map(String)
    .filter((x: string) => w.interests.includes(x));
  const dayKeys = content.days.map((d) => d.key);
  const attendDays = String(b.attend_days ?? "");
  if (attendDays !== "both" && !dayKeys.includes(attendDays)) return bad("请选择想参加哪一晚");
  if (b.consent !== true) return bad("请勾选同意个人资料使用及课程通知");

  const a = (b.attribution ?? {}) as Record<string, unknown>;
  const attribution = {
    utm_source: s(a.utm_source, 80),
    utm_medium: s(a.utm_medium, 80),
    utm_campaign: s(a.utm_campaign, 160),
    utm_content: s(a.utm_content, 160),
    referrer: s(a.referrer, 300),
    fbclid: s(a.fbclid, 300),
  };

  let reg;
  try {
    reg = await store().addRegistration({
      webinar_slug: w.slug,
      cohort: w.cohort,
      name,
      email,
      phone,
      country,
      interest: null,
      occupation,
      interests,
      attend_days: attendDays,
      consent: true,
      consent_at: new Date().toISOString(),
      utm_source: attribution.utm_source,
      utm_medium: attribution.utm_medium,
      utm_campaign: attribution.utm_campaign,
      utm_content: attribution.utm_content,
      referrer: attribution.referrer,
      source: classifySource(attribution),
    });
  } catch (e) {
    console.error("register failed", e);
    return bad("系统忙，请稍后再试（" + ((e as { message?: string }).message ?? "db error").slice(0, 120) + "）", 500);
  }
  return NextResponse.json({ id: reg.id, name: reg.name, pass: signAttendee(reg.id) });
}
