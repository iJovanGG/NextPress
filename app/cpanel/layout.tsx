import { notFound, redirect } from "next/navigation";
import "../globals-cpanel.css";
import { currentUser } from "NextPress/authentication/currentUser";
import { canCurrentUserAccessCpanel } from "NextPress/guards/cpanelGuards";
import { CpanelRoot } from "NextPress/cpanel-components/theme/CpanelRoot";
import { cpanelTheme } from "NextPress/cpanel-components/theme/cpanelTheme";
import { MetaTags } from "NextPress/head/HeadTags";
import { cpanelRequestContext } from "NextPress/head/cpanelRequestContext";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The real gate for the admin panel. proxy.ts only checks that a cookie exists;
// this validates the session against the database, so a forged cookie stops
// here.
export default async function AdminLayout({ children }: LayoutProps<"/cpanel">) {
  const session = await currentUser();
  if (!session) redirect("/login");

  // notFound, not a 403: the cpanel should not confirm it exists.
  if (!(await canCurrentUserAccessCpanel())) notFound();

  // Here rather than in (panel), so the page builder gets them too.
  const [metaTags, theme] = await Promise.all([
    cpanelRequestContext().then((context) =>
      nextpressRegistries.metaTags.getMetaTags("cpanel", context)
    ),
    cpanelTheme(),
  ]);

  return (
    <CpanelRoot
      initialTheme={theme}
      // Geist on <body> too: modals portal there. Important, because the body
      // rule in globals.css is unlayered and beats any utility.
      portalClassName="[&_body]:font-sans!"
      // Not fixed: a fixed box is a stacking context, and the builder's menu
      // must rise above modals that portal into <body>.
      className="flex h-dvh overflow-hidden bg-gray-50 font-sans text-gray-800 scheme-light dark:bg-gray-950 dark:text-white/90 dark:scheme-dark"
    >
      <MetaTags tags={metaTags} />
      {children}
    </CpanelRoot>
  );
}
