"use client";

import { useEffect, useMemo, useState } from "react";
import type { WebinarConfig } from "@/lib/config";
import type { Registration } from "@/lib/types";
import { api } from "@/lib/client";

export type RegRow = Registration & {
  attend_label: string;
  order_status: string;
  order_code: string | null;
  interests: string[];
  attendance: Record<string, string>;
};
export type RegData = {
  cohort: string;
  total: number;
  joined: number;
  paid: number;
  attended: [string, number][];
  byDay: [string, number][];
  bySource: [string, number][];
  byOccupation: [string, number][];
  days: { key: string; label: string }[];
  rows: RegRow[];
};

function Box({ title, items, active, onPick }: { title: string; items: [string, number][]; active?: string; onPick?: (k: string) => void }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <p className="mb-2 text-xs font-bold text-slate-400">{title}</p>
      {items.length === 0 && <p className="text-xs text-slate-400">-</p>}
      {items.slice(0, 8).map(([k, v]) => (
        <button
          type="button"
          key={k}
          onClick={() => onPick?.(active === k ? "" : k)}
          className={`flex w-full justify-between gap-2 rounded px-1 py-0.5 text-left text-xs ${active === k ? "bg-brand/10 font-bold text-brand" : "hover:bg-slate-50"}`}
        >
          <span className="truncate">{k}</span>
          <b className="tabular-nums">{v}</b>
        </button>
      ))}
    </div>
  );
}

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** 报名名单：老师控制台和独立名单页共用 */
export function RegistrationList({ w, hostKey }: { w: WebinarConfig; hostKey: string }) {
  const [d, setD] = useState<RegData | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [fDay, setFDay] = useState("");
  const [fSource, setFSource] = useState("");
  const [fOcc, setFOcc] = useState("");

  useEffect(() => {
    const load = () =>
      api<RegData>(`/api/host/registrations?slug=${w.slug}`, undefined, hostKey)
        .then((r) => {
          setD(r);
          setErr("");
        })
        .catch((e) => setErr((e as Error).message));
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [w.slug, hostKey]);

  const rows = useMemo(() => {
    if (!d) return [];
    const s = q.trim().toLowerCase();
    return d.rows.filter(
      (r) =>
        (!fDay || r.attend_label === fDay) &&
        (!fSource || (r.source ?? "-") === fSource) &&
        (!fOcc || (r.occupation ?? "-") === fOcc) &&
        (!s || [r.name, r.email, r.phone, r.source, r.occupation, r.interests.join(" ")].join(" ").toLowerCase().includes(s))
    );
  }, [d, q, fDay, fSource, fOcc]);

  if (err && !d) return <p className="text-sm text-red-600">{err}</p>;
  if (!d) return <p className="text-slate-400">载入中…</p>;
  const filtered = fDay || fSource || fOcc || q;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          [d.total, "报名人数"],
          ...d.attended.map(([l, n]) => [n, `出席 ${l}`] as [number, string]),
          [d.paid, "正式课已付款"],
        ].map(([v, l]) => (
          <div key={String(l)} className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="text-2xl font-extrabold tabular-nums">{v}</div>
            <div className="text-xs text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <Box title="参加哪一晚（点一下筛选）" items={d.byDay} active={fDay} onPick={setFDay} />
        <Box title="报名来源" items={d.bySource} active={fSource} onPick={setFSource} />
        <Box title="职业" items={d.byOccupation} active={fOcc} onPick={setFOcc} />
      </div>
      <div className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索名字 / 电话 / 兴趣 / 来源"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
        />
        <a
          href={`/api/host/registrations?slug=${w.slug}&format=csv&key=${encodeURIComponent(hostKey)}`}
          className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
        >
          ⬇ Excel
        </a>
      </div>
      <p className="text-xs text-slate-500">
        显示 {rows.length} / {d.total} 人
        {filtered && (
          <button
            className="ml-2 font-semibold text-brand"
            onClick={() => {
              setQ("");
              setFDay("");
              setFSource("");
              setFOcc("");
            }}
          >
            清除筛选
          </button>
        )}
      </p>

      {/* 手机：卡片 */}
      <div className="space-y-2 md:hidden">
        {rows.map((r) => (
          <div key={r.id} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{r.name}</p>
                {/^\d+$/.test(r.phone) ? (
                  <a href={`https://wa.me/${r.phone}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-emerald-600">
                    +{r.phone}
                  </a>
                ) : (
                  <span className="text-sm text-slate-400">（没留电话）</span>
                )}
                <p className="truncate text-xs text-slate-400">{r.email}</p>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400">{fmtTime(r.created_at)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {r.occupation && <span className="rounded-full bg-slate-100 px-2 py-0.5">{r.occupation}</span>}
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-brand">{r.attend_label}</span>
              {r.interests.map((i) => (
                <span key={i} className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                  {i}
                </span>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>来源：{r.source ?? "-"}</span>
              {d.days.map((day) => (
                <span key={day.key} className={r.attendance[day.key] ? "text-emerald-600" : ""}>
                  {r.attendance[day.key] ? "✅" : "—"} {day.label}
                </span>
              ))}
              {r.order_status !== "-" && <span className="font-semibold">正式课：{r.order_status}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* 电脑：表格 */}
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm md:block">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2">报名时间</th>
              <th className="px-3 py-2">名字</th>
              <th className="px-3 py-2">WhatsApp / Email</th>
              <th className="px-3 py-2">职业</th>
              <th className="px-3 py-2">感兴趣的课题</th>
              <th className="px-3 py-2">参加</th>
              <th className="px-3 py-2">来源</th>
              <th className="px-3 py-2">出席</th>
              <th className="px-3 py-2">正式课</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-2 text-xs text-slate-400">{fmtTime(r.created_at)}</td>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2">
                  {/^\d+$/.test(r.phone) ? (
                    <a href={`https://wa.me/${r.phone}`} target="_blank" rel="noreferrer" className="text-emerald-600 hover:underline">
                      +{r.phone}
                    </a>
                  ) : (
                    <span className="text-slate-400">（没留电话）</span>
                  )}
                  <div className="text-xs text-slate-400">{r.email}</div>
                </td>
                <td className="px-3 py-2 text-xs">{r.occupation ?? "-"}</td>
                <td className="px-3 py-2 text-xs">{r.interests.join("、") || "-"}</td>
                <td className="px-3 py-2 text-xs">{r.attend_label}</td>
                <td className="px-3 py-2 text-xs">
                  <div>{r.source ?? "-"}</div>
                  {r.utm_campaign && <div className="text-slate-400">{r.utm_campaign}</div>}
                </td>
                <td className="px-3 py-2 text-xs">
                  {d.days.map((day) => (
                    <div key={day.key} className={r.attendance[day.key] ? "text-emerald-600" : "text-slate-300"}>
                      {r.attendance[day.key] ? "✅" : "—"} {day.label}
                    </div>
                  ))}
                </td>
                <td className="px-3 py-2 text-xs">
                  <span className={r.order_status === "已付款" ? "font-bold text-emerald-600" : "text-slate-500"}>{r.order_status}</span>
                  {r.order_code && <div className="font-mono text-[11px] text-slate-400">{r.order_code}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="py-6 text-center text-sm text-slate-400">没有符合的报名</p>}
    </div>
  );
}
