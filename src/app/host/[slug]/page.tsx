import { notFound } from "next/navigation";
import { allSlugs, getWebinar } from "@/lib/config";
import { getContent } from "@/lib/content";
import Host from "./Host";

export const metadata = { title: "老师控制台 · BAIS Webinar", robots: { index: false } };

export function generateStaticParams() {
  return allSlugs().map((slug) => ({ slug }));
}

export default async function Page({ params }: PageProps<"/host/[slug]">) {
  const w = getWebinar((await params).slug);
  if (!w) notFound();
  return <Host w={w} c={await getContent(w.slug)} />;
}
