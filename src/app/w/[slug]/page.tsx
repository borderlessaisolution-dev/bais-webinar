import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { allSlugs, getWebinar } from "@/lib/config";
import { getContent } from "@/lib/content";
import Landing from "./Landing";

export async function generateMetadata({ params }: PageProps<"/w/[slug]">): Promise<Metadata> {
  const w = getWebinar((await params).slug);
  if (!w) return {};
  const c = await getContent(w.slug);
  const title = `${c.titleLines.join("")}｜${c.eventName}`;
  const description = `${c.subtitle} · ${c.days.map((d) => d.theme).join(" + ")} · ${c.slogan}`;
  return {
    title,
    description,
    openGraph: { title, description, images: [{ url: w.posters.og, width: 1200, height: 675 }] },
  };
}

export function generateStaticParams() {
  return allSlugs().map((slug) => ({ slug }));
}

export default async function Page({ params }: PageProps<"/w/[slug]">) {
  const w = getWebinar((await params).slug);
  if (!w) notFound();
  const content = await getContent(w.slug);
  return <Landing w={w} c={content} />;
}
