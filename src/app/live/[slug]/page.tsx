import { notFound } from "next/navigation";
import { allSlugs, getWebinar } from "@/lib/config";
import { getContent } from "@/lib/content";
import Classroom from "./Classroom";

export async function generateMetadata({ params }: PageProps<"/live/[slug]">) {
  const w = getWebinar((await params).slug);
  if (!w) return { title: "直播教室" };
  const c = await getContent(w.slug);
  return { title: `🔴 直播教室 · ${c.titleLines.join("")}` };
}

export function generateStaticParams() {
  return allSlugs().map((slug) => ({ slug }));
}

export default async function Page({ params }: PageProps<"/live/[slug]">) {
  const w = getWebinar((await params).slug);
  if (!w) notFound();
  return <Classroom w={w} c={await getContent(w.slug)} />;
}
