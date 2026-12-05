"use client";

const k = (slug: string) => `bais-pass-${slug}`;

export function savePass(slug: string, pass: string, name: string) {
  try {
    localStorage.setItem(k(slug), JSON.stringify({ pass, name }));
  } catch {}
}
export function loadPass(slug: string): { pass: string; name: string } | null {
  try {
    const v = localStorage.getItem(k(slug));
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function fmtDate(iso: string) {
  const d = new Date(iso);
  const wd = ["日", "一", "二", "三", "四", "五", "六"];
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dayIdx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  const h = Number(g("hour"));
  const ampm = h < 12 ? "早上" : h < 18 ? "下午" : "晚上";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return {
    date: `${g("year")}年${g("month")}月${g("day")}日（星期${wd[dayIdx] ?? ""}）`,
    time: `${ampm} ${h12}:${g("minute")}（MY / SG 时间）`,
  };
}

export async function api<T = unknown>(url: string, body?: unknown, hostKey?: string): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      ...(hostKey ? { "x-host-key": hostKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `错误 ${res.status}`);
  return data as T;
}

export const enc = new TextEncoder();
export const dec = new TextDecoder();

export function money(cents: number, currency = "MYR") {
  const sym = currency === "MYR" ? "RM" : currency;
  const v = cents / 100;
  return `${sym} ${v.toLocaleString("en-MY", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function gcalUrl(title: string, startIso: string, durationMin: number, details: string, location = "") {
  const start = new Date(startIso);
  const end = new Date(start.getTime() + durationMin * 60000);
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${f(start)}/${f(end)}`, details, location });
  return `https://calendar.google.com/calendar/render?${p}`;
}

const MY = "Asia/Kuala_Lumpur";
const WD = ["日", "一", "二", "三", "四", "五", "六"];
function parts(iso: string) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: MY,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return {
    d: g("day"),
    m: g("month"),
    y: g("year"),
    h: Number(g("hour")) % 24,
    min: g("minute"),
    wd: WD[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"))] ?? "",
  };
}
/** 26/12/2026（六） */
export function dmy(iso: string, withYear = true) {
  const p = parts(iso);
  return `${p.d}/${p.m}${withYear ? "/" + p.y : ""}（${p.wd}）`;
}
/** 星期六 */
export function weekdayLong(iso: string) {
  return "星期" + parts(iso).wd;
}
/** 8:30 PM */
export function hm12(iso: string) {
  const p = parts(iso);
  const h = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${h}:${p.min} ${p.h < 12 ? "AM" : "PM"}`;
}
/** 8:30 PM – 9:30 PM */
export function timeRange(start: string, end: string) {
  return `${hm12(start)} – ${hm12(end)}`;
}
/** datetime-local 输入框用（马来西亚时间） */
export function toLocalInput(iso: string) {
  const p = parts(iso);
  return `${p.y}-${p.m}-${p.d}T${String(p.h).padStart(2, "0")}:${p.min}`;
}
export function fromLocalInput(v: string) {
  return v.length === 16 ? `${v}:00+08:00` : v;
}

/** 现在时间（只在浏览器取，避免预渲染时用到 Date.now）；每 30 秒更新 */
import { useEffect as _useEffect, useState as _useState } from "react";
export function useNowMs(everyMs = 30000) {
  const [now, setNow] = _useState<number | null>(null);
  _useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
