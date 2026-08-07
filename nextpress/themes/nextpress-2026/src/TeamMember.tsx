import type { ReactNode } from "react";
import { NextpressMedia } from "nextpress/exports";
import type { PublicPickedMedia } from "nextpress/exports";
import type { TeamMemberData } from "./teamMemberData";

// The same check as the URL fields, because a stored value is not always checked on read.
export const SAFE_URL = /^(https?:\/\/|mailto:)/;

interface Social {
  key: string;
  label: string;
  icon: ReactNode;
}

// Heroicons has no brand logos, so the social icons are drawn here.
const SOCIALS: Social[] = [
  {
    key: "linkedin",
    label: "LinkedIn",
    icon: (
      <>
        <circle cx="4" cy="4" r="2.2" />
        <path d="M2 8.5h4V22H2zM9 8.5h3.8v1.8h.1c.5-1 1.8-2.1 3.8-2.1 4 0 4.8 2.7 4.8 6.1V22h-4v-6.9c0-1.6 0-3.7-2.3-3.7s-2.6 1.8-2.6 3.6v7H9z" />
      </>
    ),
  },
  {
    key: "twitter",
    label: "X",
    icon: <path d="M18.9 2H22l-7.2 8.2L23 22h-6.6l-5.1-6.7L5.4 22H2.3l7.7-8.8L2 2h6.8l4.6 6.1zm-1.2 18h1.8L7.4 3.9H5.5z" />,
  },
  {
    key: "facebook",
    label: "Facebook",
    icon: <path d="M14 8V6c0-.8.2-1.3 1.4-1.3H17V1.2C16.7 1.1 15.6 1 14.4 1 11.8 1 10 2.6 10 5.5V8H7v3.6h3V23h4V11.6h3l.5-3.6z" />,
  },
  {
    key: "instagram",
    label: "Instagram",
    icon: (
      <>
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
        </g>
        <circle cx="17.5" cy="6.5" r="1.2" />
      </>
    ),
  },
];

function text(raw: unknown): string {
  return typeof raw === "string" ? raw : "";
}

function renderImage(raw: unknown, name: string) {
  const image = raw as PublicPickedMedia | undefined;
  if (!image) return null;

  const media = new NextpressMedia(image);
  return (
    <img
      className="np-team__image"
      src={media.url("full")}
      srcSet={media.srcset() || undefined}
      sizes="(min-width: 768px) 400px, 100vw"
      loading="lazy"
      alt={image.alt ?? name}
    />
  );
}

function renderSocials(settings: Record<string, unknown>) {
  return SOCIALS.map((social) => {
    const url = text(settings[social.key]);
    if (!SAFE_URL.test(url)) return null;
    return (
      <a key={social.key} className="np-team__link" href={url} aria-label={social.label} target="_blank" rel="noopener">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {social.icon}
        </svg>
      </a>
    );
  });
}

export default function render({
  settings = {},
  initialData,
}: {
  settings?: Record<string, unknown>;
  initialData?: unknown;
}) {
  const name = text(settings.name);
  const role = text(settings.role);
  const heading = text(settings.heading);
  const description = text(settings.description);
  const links = (initialData as TeamMemberData | null | undefined)?.links ?? [];

  return (
    <div className="np-team np-card">
      <div className="np-team__media">
        {renderImage(settings.image, name)}
        <div className="np-team__panel">
          <div className="np-team__content">
            {heading !== "" && <p className="np-team__heading">{heading}</p>}
            {description !== "" && <p className="np-team__description">{description}</p>}
          </div>
        </div>
      </div>
      <div className="np-team__footer">
        {name !== "" && <h3 className="np-team__name">{name}</h3>}
        {role !== "" && <p className="np-team__role">{role}</p>}
        <div className="np-team__links">
          {renderSocials(settings)}
          {links.map((link, index) => (
            <a
              key={index}
              className="np-team__link"
              href={link.url}
              aria-label={link.label || undefined}
              target="_blank"
              rel="noopener"
              dangerouslySetInnerHTML={{ __html: link.svg }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
