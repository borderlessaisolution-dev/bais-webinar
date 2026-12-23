"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock, MessageCircle, Sparkles, UserRound } from "lucide-react";
import { scheduleStatus, type Content, type WebinarConfig } from "@/lib/config";
import { api, dmy, gcalUrl, savePass, timeRange, weekdayLong } from "@/lib/client";
import { captureAttribution, type Attribution } from "@/lib/attribution";
import { initPixel, trackLead } from "@/lib/pixel";
import { LineIcon } from "@/components/icons";

/* ---------------- 倒数：第一晚 → 第一晚结束后自动换第二晚 ---------------- */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Countdown({ c, slug }: { c: Content; slug: string }) {
  const now = useNow();
  if (now === null) return <div className="h-[92px]" />;
  const st = scheduleStatus(c.days, now);
  if (st.phase === "live")
    return (
      <a
        href={`/live/${slug}`}
        className="flex items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-4 text-center font-bold text-white"
      >
        <span className="live-dot h-2 w-2 rounded-full bg-red-400" />
        {st.day.label}「{st.day.theme}」正在直播 · 立即进入直播教室 →
      </a>
    );
  if (st.phase === "ended")
    return <div className="rounded-2xl bg-white/70 px-4 py-4 text-center text-sm text-plum">本期课程已结束，谢谢大家的参与 💜</div>;
  const ms = new Date(st.day.start).getTime() - now;
  const s = Math.floor(ms / 1000);
  const parts: [number, string][] = [
    [Math.floor(s / 86400), "天"],
    [Math.floor((s % 86400) / 3600), "时"],
    [Math.floor((s % 3600) / 60), "分"],
    [s % 60, "秒"],
  ];
  return (
    <div>
      <p className="mb-2 text-center text-sm font-medium text-plum">
        距离 {st.day.label}「{st.day.theme}」开课还有
      </p>
      <div className="grid grid-cols-4 gap-2 text-center">
        {parts.map(([v, l]) => (
          <div key={l} className="rounded-xl bg-ink py-2 text-white shadow-sm">
            <div className="text-2xl font-bold tabular-nums">{String(v).padStart(2, "0")}</div>
            <div className="text-[11px] text-white/60">{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function waLink(w: WebinarConfig, c: Content) {
  const t = encodeURIComponent(`你好，我想了解${c.eventName}`);
  return `https://wa.me/${w.consultPhone}?text=${t}`;
}

function SectionTitle({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mb-6 text-center">
      <h2 className="text-2xl font-extrabold tracking-wide text-ink md:text-3xl">{children}</h2>
      <div className="mx-auto mt-3 h-[3px] w-14 rounded-full bg-gradient-to-r from-gold-light via-gold to-gold-light" />
      {sub && <p className="mt-3 text-sm text-plum/80">{sub}</p>}
    </div>
  );
}

export default function Landing({ w, c }: { w: WebinarConfig; c: Content }) {
  const [done, setDone] = useState<{ id: string; name: string; days: string } | null>(null);
  const [attr, setAttr] = useState<Attribution>({});

  useEffect(() => {
    setAttr(captureAttribution());
    initPixel();
  }, []);

  useEffect(() => {
    if (done) trackLead(done.id);
  }, [done]);

  const timeLine = `每晚 ${timeRange(c.days[0].start, c.days[0].end)}（${c.timeNote}）`;

  if (done) return <Success w={w} c={c} done={done} />;

  return (
    <main className="min-h-dvh bg-cream pb-24 text-slate-900 md:pb-0">
      {/* 顶栏 */}
      <header className="sticky top-0 z-30 border-b border-lavender bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <RibbonMark />
            <div className="leading-tight">
              <div className="text-[15px] font-extrabold tracking-widest text-ink">蓝丝带</div>
              <div className="text-[11px] font-semibold tracking-wider text-plum">lansidai</div>
            </div>
          </div>
          <div className="flex-1" />
          <a
            href={waLink(w, c)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-full border border-brand/30 px-3 py-1.5 text-sm font-semibold text-brand"
          >
            <MessageCircle className="h-4 w-4" strokeWidth={1.8} /> WhatsApp 咨询
          </a>
        </div>
      </header>

      {/* 海报：电脑 16:9 / 手机 9:16，原比例显示 */}
      <section className="bg-gradient-to-b from-lavender to-cream">
        <div className="mx-auto max-w-6xl px-0 md:px-6 md:pt-6">
          <picture>
            <source media="(min-width: 768px)" srcSet={`${w.posters.desktop}.webp`} type="image/webp" />
            <source media="(min-width: 768px)" srcSet={`${w.posters.desktop}.jpg`} />
            <source srcSet={`${w.posters.mobile}.webp`} type="image/webp" />
            <img
              src={`${w.posters.mobile}.jpg`}
              alt={`${c.eventName}：${c.titleLines.join("")}`}
              className="block h-auto w-full md:rounded-3xl md:shadow-[0_20px_60px_-20px_rgba(59,19,102,0.45)]"
              fetchPriority="high"
            />
          </picture>
        </div>
      </section>

      {/* 标题 + 日期 + 报名表 */}
      <section className="mx-auto max-w-6xl px-5 pb-12 pt-8 md:grid md:grid-cols-[1.1fr_1fr] md:gap-10 md:px-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-white px-3 py-1 text-xs font-semibold text-plum">
            <Sparkles className="h-3.5 w-3.5 text-gold" strokeWidth={1.8} /> {c.eventName}
          </span>
          <h1 className="mt-4 bg-gradient-to-br from-plum via-ink to-brand bg-clip-text text-[40px] font-black leading-[1.12] text-transparent md:text-6xl">
            {c.titleLines.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </h1>
          <p className="mt-3 text-lg font-semibold text-plum">{c.subtitle}</p>
          <p className="mt-1 text-xl font-bold italic text-brand">{c.slogan}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-gradient-to-r from-gold-light to-gold px-3 py-1 text-sm font-bold text-ink">适合谁？</span>
            {c.audience.map((a) => (
              <span key={a} className="rounded-full bg-ink px-3 py-1 text-sm text-white">
                {a}
              </span>
            ))}
          </div>

          <div className="mt-6 space-y-3 rounded-3xl border border-lavender bg-white p-5 shadow-sm">
            {c.days.map((d) => (
              <div key={d.key} className="flex items-center gap-3">
                <span className="rounded-lg bg-ink px-2.5 py-1 text-xs font-bold tracking-wider text-gold-light">{d.label}</span>
                <span className="text-[15px] font-semibold text-ink">
                  {dmy(d.start, false)} · {d.theme}
                </span>
              </div>
            ))}
            <div className="flex items-center gap-2 text-sm text-plum">
              <Clock className="h-4 w-4" strokeWidth={1.8} />
              {timeLine} · {w.priceLabel}
            </div>
            <div className="pt-2">
              <Countdown c={c} slug={w.slug} />
            </div>
          </div>

          <div className="mt-5 hidden gap-3 md:flex">
            <a href="#register" className="rounded-2xl bg-ink px-7 py-4 text-lg font-extrabold text-white shadow-lg shadow-ink/20">
              立即免费报名 →
            </a>
            <a
              href={waLink(w, c)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-2xl border-2 border-lavender bg-white px-5 py-4 font-semibold text-plum"
            >
              <MessageCircle className="h-5 w-5" strokeWidth={1.8} /> 课程咨询 {w.consultDisplay}
            </a>
          </div>
        </div>

        <div id="register" className="mt-10 scroll-mt-20 md:mt-0">
          <RegForm w={w} c={c} attr={attr} onDone={setDone} />
        </div>
      </section>

      {/* 这堂课你会得到 */}
      <section className="bg-lavender/60 py-12">
        <div className="mx-auto max-w-6xl px-5 md:px-6">
          <SectionTitle>这堂课你会得到</SectionTitle>
          <div className={`grid grid-cols-2 gap-3 md:gap-4 ${c.gains.length === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>
            {c.gains.map((g, i) => (
              <div
                key={g.title}
                className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lavender md:p-5 ${
                  c.gains.length % 2 === 1 && i === c.gains.length - 1 ? "col-span-2 md:col-span-1" : ""
                }`}
              >
                <div className="grid h-11 w-11 place-items-center rounded-xl bg-lavender text-brand">
                  <LineIcon name={g.icon} className="h-6 w-6" />
                </div>
                <div className="mt-3 font-bold text-ink">{g.title}</div>
                <div className="mt-1 text-sm leading-relaxed text-slate-600">{g.text}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 两晚课程安排 */}
      <section className="py-12">
        <div className="mx-auto max-w-6xl px-5 md:px-6">
          <SectionTitle sub={timeLine}>{c.agendaTitle}</SectionTitle>
          <div className="grid gap-4 md:grid-cols-2 md:gap-6">
            {c.days.map((d) => (
              <div key={d.key} className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-lavender">
                <div className="bg-gradient-to-br from-ink to-brand px-5 py-4 text-white">
                  <div className="text-sm font-semibold text-gold-light">
                    {d.label} · {dmy(d.start)}
                  </div>
                  <div className="mt-1 text-2xl font-extrabold">{d.theme}</div>
                  <div className="mt-1 text-xs text-white/70">
                    {weekdayLong(d.start)} {timeRange(d.start, d.end)}
                  </div>
                </div>
                <ol className="divide-y divide-lavender/70 px-5">
                  {d.agenda.map((a) => (
                    <li key={a.time + a.text} className="flex gap-4 py-3">
                      <span className="w-[72px] shrink-0 text-sm font-semibold tabular-nums text-brand">{a.time} min</span>
                      <span className="text-[15px] text-slate-800">{a.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <a
              href="#register"
              className="inline-block rounded-2xl bg-ink px-10 py-4 text-lg font-extrabold text-white shadow-lg shadow-ink/20"
            >
              立即免费报名
            </a>
          </div>
        </div>
      </section>

      {/* 课程特色 + 导师 */}
      <section className="bg-lavender/60 py-12">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-2 md:px-6">
          <div>
            <SectionTitle>课程特色</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              {c.features.map((f, i) => (
                <div key={f} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-lavender">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-lavender text-brand">
                    <LineIcon name={(["live", "moon", "chat", "award"] as const)[i % 4]} className="h-5 w-5" />
                  </span>
                  <span className="font-semibold text-ink">{f}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <SectionTitle>主讲导师</SectionTitle>
            <div className="flex items-center gap-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-lavender">
              {c.speaker.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={c.speaker.photo}
                  alt={c.speaker.name}
                  className="h-28 w-28 shrink-0 rounded-2xl object-cover object-top ring-2 ring-gold-light"
                />
              ) : (
                <div className="grid h-28 w-28 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-lavender to-lilac text-ink ring-2 ring-gold-light">
                  <UserRound className="h-12 w-12" strokeWidth={1.3} />
                </div>
              )}
              <div>
                <div className="font-serif text-2xl font-bold italic text-ink">{c.speaker.name}</div>
                <ul className="mt-2 space-y-1">
                  {c.speaker.roles.map((r) => (
                    <li key={r} className="flex items-start gap-1.5 text-sm text-slate-700">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={2.2} /> {r}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 页尾 */}
      <footer className="bg-ink px-5 py-10 text-center text-sm text-white/70">
        <div className="mx-auto max-w-6xl">
          <p className="font-semibold text-white">{c.eventName}</p>
          <p className="mt-2">
            课程咨询 WhatsApp：
            <a href={waLink(w, c)} target="_blank" rel="noreferrer" className="font-semibold text-gold-light underline">
              {w.consultDisplay}
            </a>
          </p>
          <p className="mt-2">
            <a href="/privacy" className="underline">
              隐私政策 Privacy Policy
            </a>
          </p>
          <p className="mt-4 text-xs text-white/40">Powered by BAIS Webinar · Borderless AI Solution</p>
        </div>
      </footer>

      {/* 手机底部固定按钮：报名 / 咨询分开 */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-lavender bg-cream/95 p-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur md:hidden">
        <a
          href={waLink(w, c)}
          target="_blank"
          rel="noreferrer"
          aria-label="WhatsApp 咨询"
          className="grid w-14 shrink-0 place-items-center rounded-xl border-2 border-lavender bg-white text-brand"
        >
          <MessageCircle className="h-6 w-6" strokeWidth={1.8} />
        </a>
        <a href="#register" className="flex-1 rounded-xl bg-ink py-3.5 text-center font-extrabold text-white">
          立即免费报名 · 名额有限
        </a>
      </div>
    </main>
  );
}

function RibbonMark() {
  return (
    <svg viewBox="0 0 32 40" className="h-9 w-7" aria-hidden>
      <defs>
        <linearGradient id="rb" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#7b3fb3" />
          <stop offset="1" stopColor="#3b1366" />
        </linearGradient>
      </defs>
      <path
        d="M16 3c-5 0-8 3.6-8 8 0 3.4 2 6.6 4.4 9.6L4 35l5 2 7-11.4L23 37l5-2-8.4-14.4C22 17.6 24 14.4 24 11c0-4.4-3-8-8-8Zm0 5c2 0 3 1.4 3 3.2 0 1.8-1.2 4-3 6.4-1.8-2.4-3-4.6-3-6.4C13 9.4 14 8 16 8Z"
        fill="url(#rb)"
      />
    </svg>
  );
}

/* ---------------- 报名表格 ---------------- */
type Form = {
  name: string;
  email: string;
  phone: string;
  country: string;
  occupation: string;
  interests: string[];
  attend_days: string;
  consent: boolean;
};

function fullPhone(country: string, raw: string) {
  const d = raw.replace(/\D/g, "");
  const cc = country === "SG" ? "65" : "60";
  if (d.startsWith(cc)) return d;
  return cc + d.replace(/^0+/, "");
}

function RegForm({
  w,
  c,
  attr,
  onDone,
}: {
  w: WebinarConfig;
  c: Content;
  attr: Attribution;
  onDone: (d: { id: string; name: string; days: string }) => void;
}) {
  const [f, setF] = useState<Form>({
    name: "",
    email: "",
    phone: "",
    country: "MY",
    occupation: "",
    interests: [],
    attend_days: "",
    consent: false,
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!f.occupation) return setErr("请选择您的职业");
    if (!f.attend_days) return setErr("请选择想参加哪一晚");
    if (!f.consent) return setErr("请勾选同意个人资料使用及课程通知");
    setBusy(true);
    try {
      const r = await api<{ id: string; pass: string; name: string }>("/api/register", {
        slug: w.slug,
        ...f,
        phone: fullPhone(f.country, f.phone),
        attribution: attr,
      });
      // 资料存进后台成功后，才显示加入群组按钮
      savePass(w.slug, r.pass, r.name);
      onDone({ id: r.id, name: r.name, days: f.attend_days });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const input =
    "mt-1 w-full rounded-xl border border-lavender bg-cream px-3.5 py-3 text-base text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20";
  const field =
    "rounded-xl border border-lavender bg-cream py-3 text-base text-slate-900 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20";
  const chip = (on: boolean) =>
    `rounded-full border px-3.5 py-2 text-sm transition active:scale-95 ${
      on ? "border-brand bg-brand text-white" : "border-lavender bg-white text-slate-700"
    }`;
  const dayOpts = [
    ...c.days.map((d) => ({ v: d.key, l: `${d.label} — ${d.theme}`, s: `${dmy(d.start, false)} ${timeRange(d.start, d.end)}` })),
    { v: "both", l: "两晚都参加", s: "推荐 · 完整学习两大核心技术" },
  ];

  return (
    <form onSubmit={submit} className="rounded-3xl bg-white p-5 shadow-xl shadow-ink/10 ring-1 ring-lavender md:p-6">
      <div className="flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-brand" strokeWidth={1.8} />
        <h2 className="text-xl font-extrabold text-ink">免费报名</h2>
        <span className="ml-auto rounded-full bg-gold-light/60 px-2.5 py-0.5 text-xs font-bold text-ink">名额有限</span>
      </div>
      <p className="mt-1 text-sm text-slate-500">填好资料后加入 WhatsApp 学习群组，直播链接会在群内发布。</p>

      <div className="mt-5 space-y-4">
        <label className="block text-sm font-semibold text-ink">
          名字 <span className="text-red-500">*</span>
          <input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="您的名字" className={input} autoComplete="name" />
        </label>
        <label className="block text-sm font-semibold text-ink">
          Email <span className="text-red-500">*</span>
          <input
            required
            type="email"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            placeholder="you@email.com"
            className={input}
            autoComplete="email"
          />
        </label>
        <label className="block text-sm font-semibold text-ink">
          WhatsApp 号码 <span className="text-red-500">*</span>
          <div className="mt-1 flex gap-2">
            <select
              aria-label="国家区号"
              value={f.country}
              onChange={(e) => setF({ ...f, country: e.target.value })}
              className={field + " w-[100px] shrink-0 px-2"}
            >
              <option value="MY">🇲🇾 +60</option>
              <option value="SG">🇸🇬 +65</option>
            </select>
            <input
              required
              inputMode="tel"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
              placeholder={f.country === "SG" ? "8123 4567" : "012-345 6789"}
              className={field + " min-w-0 flex-1 px-3.5"}
              autoComplete="tel"
            />
          </div>
        </label>

        <fieldset>
          <legend className="text-sm font-semibold text-ink">
            您的职业是？ <span className="text-red-500">*</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {w.occupations.map((o) => (
              <button type="button" key={o} onClick={() => setF({ ...f, occupation: o })} className={chip(f.occupation === o)}>
                {o}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-ink">
            最想了解什么？<span className="font-normal text-slate-400">（可多选）</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {w.interests.map((o) => {
              const on = f.interests.includes(o);
              return (
                <button
                  type="button"
                  key={o}
                  onClick={() => setF({ ...f, interests: on ? f.interests.filter((x) => x !== o) : [...f.interests, o] })}
                  className={chip(on)}
                >
                  {on && <Check className="-ml-1 mr-1 inline h-3.5 w-3.5" strokeWidth={2.5} />}
                  {o}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold text-ink">
            您想参加哪一晚的课程？ <span className="text-red-500">*</span>
          </legend>
          <div className="mt-2 space-y-2">
            {dayOpts.map((o) => {
              const on = f.attend_days === o.v;
              return (
                <button
                  type="button"
                  key={o.v}
                  onClick={() => setF({ ...f, attend_days: o.v })}
                  className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition ${
                    on ? "border-brand bg-lavender/50" : "border-lavender bg-white"
                  }`}
                >
                  <span
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${
                      on ? "border-brand bg-brand" : "border-lilac"
                    }`}
                  >
                    {on && <span className="h-2 w-2 rounded-full bg-white" />}
                  </span>
                  <span>
                    <span className="block font-semibold text-ink">{o.l}</span>
                    <span className="block text-xs text-slate-500">{o.s}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="flex items-start gap-3 rounded-2xl bg-cream p-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={f.consent}
            onChange={(e) => setF({ ...f, consent: e.target.checked })}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#6b2fa0]"
          />
          <span>
            我同意蓝丝带 Lansidai 使用以上资料，以 WhatsApp / Email 发送本课程通知及相关课程资讯，并已阅读
            <a href="/privacy" target="_blank" className="font-semibold text-brand underline">
              《隐私政策》
            </a>
            。
          </span>
        </label>
      </div>

      {err && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{err}</p>}
      <button
        disabled={busy}
        className="mt-5 w-full rounded-2xl bg-gradient-to-r from-ink to-brand py-4 text-lg font-extrabold text-white shadow-lg shadow-ink/20 transition active:scale-[0.98] disabled:opacity-60"
      >
        {busy ? "提交中…" : "确认免费报名"}
      </button>
      <p className="mt-3 text-center text-xs text-slate-400">免费参加 · 名额有限 · 资料只用于课程通知</p>
    </form>
  );
}

/* ---------------- 报名成功 ---------------- */
function Success({ w, c, done }: { w: WebinarConfig; c: Content; done: { id: string; name: string; days: string } }) {
  const myDays = done.days === "both" ? c.days : c.days.filter((d) => d.key === done.days);
  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-b from-ink via-plum to-brand p-5 text-white">
      <div className="w-full max-w-md pop-in">
        <div className="text-center">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-gold-light to-gold text-3xl text-ink">
            <Check className="h-8 w-8" strokeWidth={3} />
          </div>
          <h1 className="text-2xl font-extrabold">恭喜您，报名成功！</h1>
          <p className="mt-2 text-white/80">欢迎参加{c.eventName.replace(/^.*?—\s*/, "蓝丝带 ")}。</p>
        </div>

        <div className="mt-6 rounded-3xl bg-white p-5 text-slate-900 shadow-2xl">
          <p className="text-sm leading-relaxed text-slate-600">请加入官方 WhatsApp 学习群组，直播链接及开课提醒将在群内发布。</p>
          <p className="mt-3 text-center text-sm font-bold text-ink">{w.groupName}</p>
          <a
            href={w.groupLink}
            className="mt-3 flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] py-4 text-lg font-extrabold text-white active:scale-[0.98]"
          >
            <MessageCircle className="h-5 w-5" strokeWidth={2} /> 立即加入 WhatsApp 群组
          </a>
          <div className="mt-4 space-y-2 border-t border-lavender pt-4">
            {myDays.map((d) => (
              <div key={d.key} className="flex items-center gap-2 text-sm">
                <span className="rounded bg-ink px-2 py-0.5 text-xs font-bold text-gold-light">{d.label}</span>
                <span className="flex-1 text-slate-700">
                  {dmy(d.start, false)} {timeRange(d.start, d.end)} · {d.theme}
                </span>
                <a
                  href={gcalUrl(`${c.eventName} · ${d.label} ${d.theme}`, d.start, 60, "直播链接会在 WhatsApp 群组发布")}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-xs font-semibold text-brand underline"
                >
                  加到日历
                </a>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-4 text-center text-sm text-white/70">
          直播当天也可以从这里进入：
          <a href={`/live/${w.slug}`} className="font-semibold text-gold-light underline">
            直播教室
          </a>
        </p>
        <div className="mt-2 text-center text-sm text-white/70">
          有问题？
          <a href={`https://wa.me/${w.consultPhone}`} target="_blank" rel="noreferrer" className="font-semibold text-gold-light underline">
            WhatsApp 咨询 {w.consultDisplay}
          </a>
        </div>
        <p className="mt-6 text-center text-xs text-white/40">Powered by BAIS Webinar · Borderless AI Solution</p>
      </div>
    </main>
  );
}
