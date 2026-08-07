import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("forbidden");
}

export default async function ForbiddenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const special = await renderSpecialPage("forbidden", await searchParams);
  if (!special) notFound();
  return special;
}
