import { NextResponse } from "next/server";
import { finishAuth, verifyState } from "@/lib/recording";

/** Google 授权完成后跳回这里：存 refresh token，再回老师控制台 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const slug = verifyState(u.searchParams.get("state") ?? "");
  if (!slug) return new NextResponse("授权链接过期了，请回老师控制台再按一次「连接 Google Drive」", { status: 400 });
  const back = new URL(`/host/${slug}`, u.origin);
  if (u.searchParams.get("error")) {
    back.searchParams.set("drive", "cancel");
    return NextResponse.redirect(back);
  }
  try {
    await finishAuth(u.origin, u.searchParams.get("code") ?? "");
    back.searchParams.set("drive", "ok");
  } catch (e) {
    back.searchParams.set("drive", "error");
    back.searchParams.set("msg", (e as Error).message.slice(0, 120));
  }
  return NextResponse.redirect(back);
}
