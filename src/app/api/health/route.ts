import { NextResponse } from "next/server";
import { db } from "@/lib/store";
import { provider } from "@/lib/payments";

/** 部署检查：环境变量有没有填、Supabase 表有没有建好（不会显示任何密码） */
export async function GET() {
  const env = (k: string) => !!process.env[k];
  const checks: Record<string, string> = {};
  const d = db();
  if (!d) checks.supabase = "❌ 没设 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY（现在用内存，资料会不见）";
  else {
    for (const t of ["registrations", "activities", "responses", "live_state", "course_sessions", "orders", "webinar_content"]) {
      const { error } = await d.from(t).select("*", { count: "exact", head: true });
      checks[t] = error ? `❌ ${error.message}` : "✅";
    }
    // 003：报名表新栏位
    const { error: e3 } = await d
      .from("registrations")
      .select("cohort, occupation, interests, attend_days, consent, source, utm_medium, utm_content, referrer, attendance", { head: true });
    checks["003 新栏位"] = e3 ? `❌ ${e3.message}` : "✅";
  }
  // Supabase key 种类：要用 service_role / secret，不能用 anon / publishable
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  let keyType = "❌ 没设";
  if (k.startsWith("sb_secret_")) keyType = "✅ secret key";
  else if (k.startsWith("sb_publishable_")) keyType = "❌ 这是 publishable key，请换成 secret key";
  else if (k.split(".").length === 3) {
    try {
      const role = JSON.parse(Buffer.from(k.split(".")[1], "base64url").toString()).role;
      keyType = role === "service_role" ? "✅ service_role" : `❌ 这是 ${role} key，请换成 service_role`;
    } catch {
      keyType = "？无法辨认";
    }
  }
  return NextResponse.json({
    supabaseKey: keyType,
    metaPixel: process.env.NEXT_PUBLIC_META_PIXEL_ID || "1506488991390148（写在程序里）",
    env: {
      NEXT_PUBLIC_LIVEKIT_URL: process.env.NEXT_PUBLIC_LIVEKIT_URL ?? "❌ 没设",
      LIVEKIT_API_KEY: env("LIVEKIT_API_KEY"),
      LIVEKIT_API_SECRET: env("LIVEKIT_API_SECRET"),
      SUPABASE_URL: process.env.SUPABASE_URL ?? "❌ 没设",
      SUPABASE_SERVICE_ROLE_KEY: env("SUPABASE_SERVICE_ROLE_KEY"),
      HOST_KEY: env("HOST_KEY"),
      APP_SECRET: env("APP_SECRET"),
      STRIPE_SECRET_KEY: env("STRIPE_SECRET_KEY"),
      payment: provider() ?? "未开通",
    },
    tables: checks,
  });
}
