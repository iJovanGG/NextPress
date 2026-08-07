import s from "./Footer.module.css";
import type { FooterData } from "./footerData";

export default function Footer({ initialData }: { initialData?: FooterData }) {
  const { siteName = "", siteSlogan = "" } = initialData ?? {};

  return (
    <footer className={s.footer}>
      <div className={s.inner}>
        <span>
          © {new Date().getFullYear()} {siteName}
        </span>
        {siteSlogan !== "" && <span className={s.slogan}>{siteSlogan}</span>}
      </div>
    </footer>
  );
}
