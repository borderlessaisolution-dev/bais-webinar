import { NextResponse } from "next/server";
import { currentDayKey, getWebinar } from "@/lib/config";
import { getContent } from "@/lib/content";
import { bad, livekitToken, signAttendee, verifyAttendee, verifyGroup } from "@/lib/server";
import { normPhone, store } from "@/lib/store";

/** 进入直播教室：用 pass（之前报名存在手机里的）或 电话/Email 查报名记录，换 LiveKit token */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  const slug = w.slug;

  const s = store();
  let reg = null;
  const id = verifyAttendee(b.pass);
  if (id) reg = await s.getRegistration(id);
  if (!reg && b.contact) reg = await s.findRegistration(slug, String(b.contact));

  // 团体入场链接（例如 JB）：不用先报名，填名字就进来
  if (!reg && b.guest) {
    const group = verifyGroup(slug, String(b.guest));
    if (!group) return bad("入场链接不正确，请向主办方拿最新链接", 403);
    const name = String(b.name ?? "").trim().slice(0, 60);
    if (name.length < 2) return bad("请填写你的名字");
    const rawPhone = String(b.phone ?? "").trim();
    const phone = rawPhone ? normPhone(rawPhone) : "";
    if (rawPhone && (phone.length < 9 || phone.length > 15)) return bad("WhatsApp 号码不对（可以不填）");
    if (phone) reg = await s.findRegistration(slug, phone);
    if (!reg) {
      try {
        reg = await s.addRegistration({
          webinar_slug: slug,
          cohort: w.cohort,
          name,
          email: "",
          // 没留电话的给一个内部编号（不会发 WhatsApp）
          phone: phone || `${group.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`,
          country: "MY",
          interest: null,
          occupation: null,
          interests: [],
          attend_days: null,
          consent: false,
          consent_at: null,
          utm_source: group,
          utm_medium: "group-link",
          utm_campaign: null,
          utm_content: null,
          referrer: null,
          source: `团体:${group}`,
        });
      } catch (e) {
        console.error("guest join failed", e);
        return bad("系统忙，请稍后再试", 500);
      }
    }
  }
  if (!reg || reg.webinar_slug !== slug) return bad("找不到报名记录", 404);

  await s.markJoined(reg.id, currentDayKey((await getContent(slug)).days));
  // 每部设备 / 每个分页各用一个连线身份：同一个报名在两部手机打开，也不会把另一部踢掉
  const device = crypto.randomUUID().slice(0, 8);
  const lk = await livekitToken({ slug, identity: `${reg.id}~${device}`, name: reg.name, host: false });
  return NextResponse.json({ ...lk, name: reg.name, id: reg.id, pass: signAttendee(reg.id) });
}
