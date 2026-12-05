"use client";

// Meta Pixel：只送 PageView 和 Lead（不带任何个人或课程选择资料）
type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

// 蓝丝带 Webinar Pixel（Pixel ID 本来就会出现在网页上，不是机密）
export const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "1506488991390148";
let inited = false;

export function initPixel() {
  if (!PIXEL_ID || inited || typeof window === "undefined") return;
  inited = true;
  if (!window.fbq) {
    const n: Fbq = function (...args: unknown[]) {
      if (n.callMethod) (n.callMethod as (...a: unknown[]) => void)(...args);
      else n.queue!.push(args);
    } as Fbq;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    window.fbq = n;
    window._fbq = n;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq!("init", PIXEL_ID);
  window.fbq!("track", "PageView");
}

/** 报名成功：同一个报名只算一次（eventID = 报名编号，Meta 也会用它去重） */
export function trackLead(registrationId: string) {
  if (!PIXEL_ID || !window.fbq) return;
  const k = `bais-lead-${registrationId}`;
  try {
    if (localStorage.getItem(k)) return;
    localStorage.setItem(k, "1");
  } catch {}
  window.fbq("track", "Lead", {}, { eventID: `reg-${registrationId}` });
}
