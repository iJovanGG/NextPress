import { createElement } from "react";
import { HEADING_TAGS, SUBHEADING_TAGS, oneOf } from "../basic";
import { validLink } from "../container";

export default function HeadingElement({ settings = {} }: { settings?: Record<string, unknown>; [prop: string]: unknown }) {
  const link = validLink(settings.link);
  const title = String(settings.title ?? "");
  const subheading = String(settings.subheading ?? "");

  const titleNode = createElement(
    oneOf(HEADING_TAGS, settings.tag, "h2"),
    { className: "np-core-heading__title" },
    link ? (
      <a
        className="np-core-heading__link"
        href={link}
        {...(settings.newTab === true ? { target: "_blank", rel: "noopener" } : {})}
      >
        {title}
      </a>
    ) : (
      title
    )
  );

  if (!subheading) return titleNode;

  const subheadingNode = createElement(
    oneOf(SUBHEADING_TAGS, settings.subheadingTag, "p"),
    { className: "np-core-heading__subheading" },
    subheading
  );

  // The outer tag only exists to carry the modifier, so below needs none.
  return settings.subheadingPosition === "above" ? (
    <div className="np-core-heading--subheading-above flex flex-col">
      {subheadingNode}
      {titleNode}
    </div>
  ) : (
    <>
      {titleNode}
      {subheadingNode}
    </>
  );
}
