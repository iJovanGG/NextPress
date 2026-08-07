import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";
import { isLoggedIn } from "NextPress/authentication/currentUser";
import { canCurrentUserAccessCpanel } from "NextPress/guards/cpanelGuards";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("login");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await isLoggedIn()) {
    redirect((await canCurrentUserAccessCpanel()) ? "/cpanel/dashboard" : "/");
  }

  const special = await renderSpecialPage("login", await searchParams);
  if (!special) notFound();
  return special;
}
