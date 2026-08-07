import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { COLOR_MODE_COOKIE, parseColorMode } from "NextPress/exports/setModeBodyClass";
import Bootstrapper from "NextPress/bootstraps/Bootstrapper";
import { RegistryPrecedenceAnchor } from "NextPress/head/HeadTags";
import { RequiredPrecedenceAnchor } from "NextPress/addon-runtime/slot/AddonStylesheet";
import { siteMetadata } from "NextPress/head/pageMetadata";
import { getSiteSettings } from "NextPress/head/siteSettings";
import { getSiteDateSettings } from "NextPress/site-options/siteDateFormat";
import { SiteSettingsProvider } from "NextPress/site-options/SiteSettingsProvider";
import { botDetectionSiteKey } from "NextPress/forms/server/botDetection";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Every page reads cookies and site options, so none can be prerendered at build.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return siteMetadata(await getSiteSettings());
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [{ locale }, dateSettings] = await Promise.all([getSiteSettings(), getSiteDateSettings()]);
  const mode = parseColorMode((await cookies()).get(COLOR_MODE_COOKIE)?.value);

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* The cpanel bar's inline script adds classes to the body before React hydrates. */}
      <body
        suppressHydrationWarning
        className={`np-main-content flex min-h-full flex-col ${mode ?? ""}`.trim()}
      >
        <RegistryPrecedenceAnchor />
        <RequiredPrecedenceAnchor />
        <Bootstrapper />
        <SiteSettingsProvider dateSettings={dateSettings} botDetectionSiteKey={botDetectionSiteKey()}>
          {children}
        </SiteSettingsProvider>
      </body>
    </html>
  );
}
