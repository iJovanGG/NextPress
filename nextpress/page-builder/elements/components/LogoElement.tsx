import Link from "next/link";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import type { LogoData } from "../logo";

function LogoImage({ media, alt, className }: { media: PublicPickedMedia; alt: string; className: string }) {
  const { width, height } = media.sizes.full;
  // Plain <img>, as the Image element: the media host serves through its CDN already.
  return (
    <img
      src={new NextpressMedia(media).url("full")}
      width={width}
      height={height}
      alt={alt}
      className={`np-core-logo__image block h-auto w-auto ${className}`}
    />
  );
}

export default function LogoElement({
  settings = {},
  initialData,
  documentContext,
}: {
  settings?: Record<string, unknown>;
  initialData?: unknown;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const data = initialData as LogoData | null | undefined;
  const light = data?.logo ?? data?.logoDark;
  const dark = data?.logoDark ?? data?.logo;

  if (!light || !dark) {
    if (documentContext !== "builder") return null;
    return (
      <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
        Set the logo in the general options
      </div>
    );
  }

  const alt = data?.siteName ?? "";
  const logo =
    light === dark ? (
      <LogoImage media={light} alt={alt} className="" />
    ) : (
      <>
        <LogoImage media={light} alt={alt} className="dark:hidden" />
        <LogoImage media={dark} alt={alt} className="hidden dark:block" />
      </>
    );

  if (settings.link === false) return logo;
  return (
    <Link href="/" className="inline-block">
      {logo}
    </Link>
  );
}
