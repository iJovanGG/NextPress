import Link from "next/link";
import { NextpressMedia } from "nextpress/exports";
import type { PublicPickedMedia } from "nextpress/exports";
import s from "./Header.module.css";
import DarkModeToggle from "./DarkModeToggle";
import MobileMenu from "./MobileMenu";
import ScrollWatcher from "./ScrollWatcher";
import type { HeaderData } from "./headerData";

function LogoImage({ media, alt, className }: { media: PublicPickedMedia; alt: string; className: string }) {
  const { width, height } = media.sizes.full;
  return <img src={new NextpressMedia(media).url("full")} width={width} height={height} alt={alt} className={className} />;
}

function Logo({ logo, logoDark, alt }: { logo?: PublicPickedMedia; logoDark?: PublicPickedMedia; alt: string }) {
  const light = logo ?? logoDark;
  const dark = logoDark ?? logo;
  if (!light || !dark) return null;
  if (light === dark) return <LogoImage media={light} alt={alt} className={s.logo} />;

  return (
    <span className={s.wrapper}>
      <LogoImage media={light} alt={alt} className={`${s.logo} ${s.logoLight}`} />
      <LogoImage media={dark} alt={alt} className={`${s.logo} ${s.logoDark}`} />
    </span>
  );
}

export default function Header({ initialData }: { initialData?: HeaderData }) {
  const { siteName = "", siteSlogan = "", logo, logoDark, menu = [] } = initialData ?? {};
  const hasLogo = logo !== undefined || logoDark !== undefined;

  return (
    <header className={s.header}>
      <div className={s.inner}>
        <Link href="/" className={s.brand}>
          {hasLogo ? (
            <Logo logo={logo} logoDark={logoDark} alt={siteName} />
          ) : (
            <span className={s.wrapper}>
              <span className={s.name}>{siteName}</span>
              {siteSlogan !== "" && <span className={s.slogan}>{siteSlogan}</span>}
            </span>
          )}
        </Link>
        <MobileMenu items={menu} />
        <DarkModeToggle />
      </div>      <ScrollWatcher />
    </header>
  );
}
