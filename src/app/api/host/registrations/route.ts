import { NextResponse } from "next/server";
import { getWebinar } from "@/lib/config";
import { commerce } from "@/lib/commerce";
import { getContent } from "@/lib/content";
import { bad, isHost } from "@/lib/server";
import { store } from "@/lib/store";
import type { Order } from "@/lib/types";

const ORDER_LABEL: Record<string, string> = { paid: "已付款", pending: "付款中", cancelled: "已取消", expired: "已过期" };

export async function GET(req: Request) {
  const u = new URL(req.url);
  // CSV 下载用 ?key=（浏览器直接打开链接带不了 header）
  const key = req.headers.get("x-host-key") ?? u.searchParams.get("key");
  const h = new Headers();
  if (key) h.set("x-host-key", key);
  if (!isHost(new Request(req.url, { headers: h }))) return bad("没有权限", 401);

  const w = getWebinar(u.searchParams.get("slug") ?? "");
  if (!w) return bad("Webinar 不存在", 404);
  const [rows, orders, content] = await Promise.all([
    store().listRegistrations(w.slug),
    commerce().listOrders(w.slug).catch(() => [] as Order[]),
    getContent(w.slug),
  ]);

  // 每个报名者对应的正式课程订单（已付款优先，其次最新的）
  const now = Date.now();
  const orderOf = new Map<string, Order>();
  for (const o of orders) {
    const st = o.status === "pending" && new Date(o.hold_expires_at).getTime() < now ? "expired" : o.status;
    const k = o.registration_id ?? `email:${o.email.toLowerCase()}`;
    const cur = orderOf.get(k);
    if (!cur || (st === "paid" && cur.status !== "paid")) orderOf.set(k, { ...o, status: st });
  }
  const dayLabel = (v: string) => {
    if (v === "both") return "两晚都参加";
    const d = content.days.find((x) => x.key === v);
    return d ? `${d.label} ${d.theme}` : v;
  };
  const enriched = rows.map((r) => {
    const o = orderOf.get(r.id) ?? orderOf.get(`email:${r.email.toLowerCase()}`);
    return {
      ...r,
      interests: Array.isArray(r.interests) ? r.interests : [],
      attendance: r.attendance ?? {},
      attend_label: r.attend_days ? dayLabel(r.attend_days) : r.interest ?? "-",
      order_status: o ? ORDER_LABEL[o.status] ?? o.status : "-",
      order_code: o?.code ?? null,
    };
  });

  if (u.searchParams.get("format") === "csv") {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [
      "期数",
      "报名时间",
      "名字",
      "Email",
      "WhatsApp",
      "国家",
      "职业",
      "感兴趣的课程",
      "参加日期",
      "报名来源",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      ...content.days.map((d) => `出席 ${d.label}`),
      "正式课程",
      "订单号",
    ];
    const lines = enriched.map((r) =>
      [
        r.cohort ?? w.cohort,
        r.created_at,
        r.name,
        r.email,
        r.phone,
        r.country,
        r.occupation,
        r.interests.join(" / "),
        r.attend_label,
        r.source,
        r.utm_source,
        r.utm_medium,
        r.utm_campaign,
        r.utm_content,
        ...content.days.map((d) => (r.attendance[d.key] ? "✅ " + r.attendance[d.key] : "")),
        r.order_status,
        r.order_code,
      ]
        .map(esc)
        .join(",")
    );
    return new NextResponse("﻿" + [head.map(esc).join(","), ...lines].join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${w.cohort.replace(/\s+/g, "-")}-registrations.csv"`,
      },
    });
  }

  const count = (f: (r: (typeof enriched)[number]) => string | null | undefined) => {
    const m: Record<string, number> = {};
    for (const r of enriched) {
      const k = f(r) || "-";
      m[k] = (m[k] ?? 0) + 1;
    }
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  return NextResponse.json({
    cohort: w.cohort,
    total: enriched.length,
    joined: enriched.filter((r) => r.joined_at).length,
    attended: content.days.map((d) => [d.label, enriched.filter((r) => r.attendance[d.key]).length] as [string, number]),
    paid: enriched.filter((r) => r.order_status === "已付款").length,
    byDay: count((r) => r.attend_label),
    bySource: count((r) => r.source),
    byOccupation: count((r) => r.occupation),
    days: content.days.map((d) => ({ key: d.key, label: d.label })),
    rows: enriched.slice(0, 1000),
  });
}
