import type { Metadata } from "next";
import type { ReactElement } from "react";
import PublicPage, { publicPageMetadata } from "./PublicPage";
import DefaultSpecialPage from "./DefaultSpecialPage";
import { lookupSpecialPage } from "NextPress/special-pages/lookupSpecialPage";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { defaultSpecialPageMetadata } from "NextPress/head/pageMetadata";
import { getSiteSettings } from "NextPress/head/siteSettings";

// `fallbackLabel` titles the page when the type shows nothing.
export async function specialPageMetadata(name: string, fallbackLabel?: string): Promise<Metadata> {
  const staticRoute = nextpressRegistries.specialPages.get(name)?.staticRoute ?? "/";
  const site = await getSiteSettings();
  const metadata = await lookupSpecialPage(name, {
    page: (page) => publicPageMetadata(page, staticRoute),
    defaultContent: async ({ label }) => defaultSpecialPageMetadata(label, site),
  });

  if (metadata) return metadata;
  if (!fallbackLabel) return {};
  return defaultSpecialPageMetadata(fallbackLabel, site);
}

// Null when the type shows nothing, so the caller can show its fallback.
export async function renderSpecialPage(
  name: string,
  searchParams: Record<string, string | string[] | undefined>
): Promise<ReactElement | null> {
  const path = nextpressRegistries.specialPages.get(name)?.staticRoute ?? "/";

  return lookupSpecialPage(name, {
    page: (page) => <PublicPage page={page} path={path} params={{}} searchParams={searchParams} />,
    defaultContent: (defaultContent) => (
      <DefaultSpecialPage name={name} path={path} defaultContent={defaultContent} searchParams={searchParams} />
    ),
  });
}
