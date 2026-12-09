"use client";

import { useEffect, useState } from "react";
import type { WebinarConfig } from "@/lib/config";
import { api } from "@/lib/client";
import { RegistrationList } from "@/components/Registrations";

const KEY = "bais-host-key"; // 跟老师控制台共用同一个密码

/** 独立的报名名单页：不用开直播，手机也能看 */
export default function Admin({ w }: { w: WebinarConfig }) {
  const [hostKey, setHostKey] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [err, setErr] = useState("");
  const [checking, setChecking] = useState(true);

  const enter = async (k: string) => {
    setErr("");
    try {
      await api(`/api/host/registrations?slug=${w.slug}`, undefined, k);
      localStorage.setItem(KEY, k);
      setHostKey(k);
    } catch (e) {
      localStorage.removeItem(KEY);
      setErr((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const k = localStorage.getItem(KEY);
    if (k) enter(k);
    else setChecking(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!hostKey)
    return (
      <main className="grid min-h-dvh place-items-center bg-ink p-5">
        {checking ? (
          <p className="text-white/70">载入中…</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enter(input);
            }}
            className="w-full max-w-sm rounded-2xl bg-white p-6"
          >
            <p className="text-xs font-semibold text-slate-400">{w.cohort}</p>
            <h1 className="text-xl font-bold">📋 报名名单</h1>
            <input
              type="password"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="老师控制台密码（Host key）"
              className="mt-5 w-full rounded-xl border border-slate-200 px-3.5 py-3 outline-none focus:border-brand"
            />
            {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
            <button className="mt-4 w-full rounded-xl bg-brand py-3 font-bold text-white">进入</button>
          </form>
        )}
      </main>
    );

  return (
    <main className="min-h-dvh bg-slate-100">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-ink px-4 py-3 text-white">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-white/60">{w.brand}</p>
          <h1 className="truncate font-bold">📋 {w.cohort} · 报名名单</h1>
        </div>
        <a href={`/host/${w.slug}`} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">
          🎙 老师控制台
        </a>
        <button
          onClick={() => {
            localStorage.removeItem(KEY);
            setHostKey(null);
          }}
          className="shrink-0 text-xs text-white/60"
        >
          登出
        </button>
      </header>
      <div className="mx-auto max-w-6xl p-4">
        <RegistrationList w={w} hostKey={hostKey} />
      </div>
    </main>
  );
}
