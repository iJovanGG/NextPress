import type { MetadataRoute } from "next";
import { siteUrl } from "NextPress/head/siteUrl";

// Read at each request, because the site URL comes from the environment.
export const dynamic = "force-dynamic";

// /plugin, /theme and /builder-stylesheets stay open: public pages load their
// scripts and styles from there.
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();

  return {
    rules: { userAgent: "*", disallow: ["/cpanel", "/api"] },
    sitemap: base ? `${base}/sitemap.xml` : undefined,
  };
}
