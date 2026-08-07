import { renderRichText } from "nextpress/exports/components";
import type { IconBoxData } from "./iconBoxData";

const TITLE_TAGS = ["h2", "h3", "h4", "h5", "h6", "p", "div"] as const;
type TitleTag = (typeof TITLE_TAGS)[number];

// The same check as the core link settings, because a stored value is not always checked on read.
const LINK = /^(https?:\/\/|\/|#|mailto:|tel:)/;

function titleTag(raw: unknown): TitleTag {
  return TITLE_TAGS.find((tag) => tag === raw) ?? "h3";
}

function text(raw: unknown): string {
  return typeof raw === "string" ? raw : "";
}

// A description stored as plain text, before it became rich text, shows as one paragraph.
function renderDescription(raw: unknown) {
  if (typeof raw === "string") return raw === "" ? null : <p>{raw}</p>;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  return renderRichText(raw);
}

// The core button classes, so the theme button and text link styles apply.
function linkClassName(style: unknown): string {
  const variant = style === "button" ? "primary" : "text";
  return `np-iconbox__link np-core-button__link np-core-button--${variant} np-core-button--md`;
}

function renderLink(settings: Record<string, unknown>) {
  const href = typeof settings.link === "string" && LINK.test(settings.link) ? settings.link : "";
  const label = text(settings.linkText);
  if (href === "" || label === "") return null;

  const newTab = settings.newTab === true ? { target: "_blank", rel: "noopener" } : {};
  return (
    <a className={linkClassName(settings.linkStyle)} href={href} {...newTab}>
      {label}
    </a>
  );
}

export default function render({
  settings = {},
  initialData,
}: {
  settings?: Record<string, unknown>;
  initialData?: unknown;
}) {
  const svg = (initialData as IconBoxData | null | undefined)?.svg ?? "";
  const title = text(settings.title);
  const description = renderDescription(settings.description);
  const Title = titleTag(settings.titleTag);
  const card = settings.card === true ? " np-card" : "";
  const circle = settings.circle === false ? "" : " np-iconbox__icon--circle";

  return (
    <div className={`np-iconbox${card}`}>
      {svg !== "" && <div className={`np-iconbox__icon${circle}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />}
      <div className="np-iconbox__body">
        {title !== "" && <Title className="np-iconbox__title">{title}</Title>}
        {description !== null && <div className="np-iconbox__description">{description}</div>}
        {renderLink(settings)}
      </div>
    </div>
  );
}
