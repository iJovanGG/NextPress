import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("not-found");
}

export default async function NotFoundPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const special = await renderSpecialPage("not-found", await searchParams);
  if (!special) notFound();
  return special;
}
