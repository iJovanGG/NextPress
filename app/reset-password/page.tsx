import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("reset-password");
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const special = await renderSpecialPage("reset-password", await searchParams);
  if (!special) notFound();
  return special;
}
