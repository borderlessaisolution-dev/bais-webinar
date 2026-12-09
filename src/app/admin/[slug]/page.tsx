import { notFound } from "next/navigation";
import { allSlugs, getWebinar } from "@/lib/config";
import Admin from "./Admin";

export const metadata = { title: "报名名单 · BAIS Webinar", robots: { index: false } };

export function generateStaticParams() {
  return allSlugs().map((slug) => ({ slug }));
}

export default async function Page({ params }: PageProps<"/admin/[slug]">) {
  const w = getWebinar((await params).slug);
  if (!w) notFound();
  return <Admin w={w} />;
}
