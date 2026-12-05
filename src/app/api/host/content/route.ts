import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { ALIASES, getWebinar } from "@/lib/config";
import { contentTag, getContent, sanitizeContent } from "@/lib/content";
import { bad, isHost } from "@/lib/server";
import { store } from "@/lib/store";

/** 老师控制台「📄 页面内容」：读取 / 保存 / 还原预设 */
export async function GET(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const w = getWebinar(new URL(req.url).searchParams.get("slug") ?? "");
  if (!w) return bad("Webinar 不存在", 404);
  return NextResponse.json({ content: await getContent(w.slug), defaults: w.content });
}

export async function POST(req: Request) {
  if (!isHost(req)) return bad("没有权限", 401);
  const b = await req.json().catch(() => ({}));
  const w = getWebinar(String(b.slug ?? ""));
  if (!w) return bad("Webinar 不存在", 404);
  let c;
  try {
    c = b.reset ? w.content : sanitizeContent(w.content, b.content);
  } catch (e) {
    return bad((e as Error).message);
  }
  try {
    await store().setContent(w.slug, c);
  } catch (e) {
    return bad("保存失败：" + (e as Error).message + "（请确认已在 Supabase 跑 003_preview_class.sql）", 500);
  }
  revalidateTag(contentTag(w.slug), { expire: 0 });
  // 报名页 / 直播 / 老师端都是预先生成的页面：一起刷新
  const slugs = [w.slug, ...Object.keys(ALIASES).filter((a) => ALIASES[a] === w.slug)];
  for (const s of slugs) for (const base of ["w", "live", "host"]) revalidatePath(`/${base}/${s}`);
  return NextResponse.json({ content: c });
}
