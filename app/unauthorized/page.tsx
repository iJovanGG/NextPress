import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("unauthorized");
}

export default async function UnauthorizedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const special = await renderSpecialPage("unauthorized", await searchParams);
  if (!special) notFound();
  return special;
}
