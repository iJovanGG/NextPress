import type { MetadataRoute } from "next";
import { notFound } from "next/navigation";
import { listSitemapEntries } from "NextPress/db/queries/sitemap";
import { siteUrl } from "NextPress/head/siteUrl";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Rendered at each request: a new or changed page is listed at once, with no
// invalidation to write.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  if (!base) notFound();

  const entries = await listSitemapEntries({
    activeTargetTypes: nextpressRegistries.targetTypes.active(),
    noIndexSpecialTypes: nextpressRegistries.specialPages.noIndexNames(),
  });

  return entries.map((entry) => ({
    url: `${base}/${entry.path}`,
    lastModified: entry.lastModified,
  }));
}
