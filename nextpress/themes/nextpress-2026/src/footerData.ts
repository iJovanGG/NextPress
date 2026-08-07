import { getSiteOption } from "nextpress/exports";

export interface FooterData {
  siteName: string;
  siteSlogan: string;
}

export async function loadFooter(): Promise<FooterData> {
  const [siteName, siteSlogan] = await Promise.all([
    getSiteOption("site.name", ""),
    getSiteOption("site.slogan", ""),
  ]);

  return { siteName, siteSlogan };
}
