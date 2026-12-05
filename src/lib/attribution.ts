// 报名来源：广告网址的 UTM、fbclid、来源网站。前后端共用。

export type Attribution = {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  fbclid?: string | null;
  referrer?: string | null;
};

const KEY = "bais-attr";
const DAYS_30 = 30 * 24 * 3600 * 1000;

/** 打开报名页时调用：有广告参数就记最新的一次；没有就保留之前的 */
export function captureAttribution(): Attribution {
  try {
    const q = new URLSearchParams(location.search);
    const fresh: Attribution = {
      utm_source: q.get("utm_source") ?? q.get("src"),
      utm_medium: q.get("utm_medium"),
      utm_campaign: q.get("utm_campaign"),
      utm_content: q.get("utm_content"),
      fbclid: q.get("fbclid"),
      referrer: document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : null,
    };
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as (Attribution & { at: number }) | null;
    const hasCampaign = fresh.utm_source || fresh.fbclid;
    if (hasCampaign || !saved || Date.now() - saved.at > DAYS_30 || (!saved.referrer && fresh.referrer)) {
      const keep = hasCampaign || !saved ? fresh : { ...saved, referrer: fresh.referrer ?? saved.referrer };
      localStorage.setItem(KEY, JSON.stringify({ ...keep, at: Date.now() }));
      return keep;
    }
    return saved;
  } catch {
    return {};
  }
}

/** 分类成后台看得懂的来源 */
export function classifySource(a: Attribution): string {
  const src = (a.utm_source ?? "").toLowerCase();
  const med = (a.utm_medium ?? "").toLowerCase();
  const paid = /paid|cpc|ads?|ppc|sponsored|cpm/.test(med);
  const ref = (a.referrer ?? "").toLowerCase();
  if (/^(fb|facebook|meta)$/.test(src) || src.includes("facebook")) return paid ? "Facebook Ads" : "Facebook Organic";
  if (/^(ig|instagram)$/.test(src) || src.includes("instagram")) return paid ? "Instagram Ads" : "Instagram Organic";
  if (/^(wa|whatsapp)$/.test(src)) return "WhatsApp";
  if (/^(msg|messenger)$/.test(src)) return "Messenger";
  if (/^(an|audience_network)$/.test(src)) return "Meta Audience Network";
  if (src) return `其他：${a.utm_source}`;
  if (a.fbclid) return "Facebook / Instagram（未标记 UTM）";
  if (ref.includes("instagram.")) return "Instagram Organic";
  if (ref.includes("facebook.") || ref.includes("fb.")) return "Facebook Organic";
  if (ref.includes("whatsapp")) return "WhatsApp";
  if (ref) {
    try {
      return `网站：${new URL(a.referrer!).hostname}`;
    } catch {
      return "其他网站";
    }
  }
  return "直接打开 / WhatsApp 链接";
}
