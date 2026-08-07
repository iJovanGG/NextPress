import { createElement } from "react";
import { accordionTitleTag, groupItems } from "../grouping";
import { renderRichText, richTextHtml } from "../richTextRenderer";

const ITEM = "group border-b border-border dark:border-border-dark";
const SUMMARY =
  "flex cursor-pointer list-none items-center justify-between gap-4 py-[1em] pe-4 text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden";
const TITLE = "m-0 text-[1.25em] font-semibold [font-family:inherit] [font-style:inherit] [line-height:inherit]";

function faqJson(items: ReturnType<typeof groupItems>): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.title,
      acceptedAnswer: { "@type": "Answer", text: richTextHtml(item.content) },
    })),
  };
  // "<" is escaped so no stored text can end the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

// Server component by design: the open state is the native `open` attribute.
export default function AccordionElement({
  settings = {},
  nodeKey,
}: {
  settings?: Record<string, unknown>;
  nodeKey?: string;
  [prop: string]: unknown;
}) {
  const items = groupItems(settings.items);
  const titleTag = accordionTitleTag(settings.titleTag);
  const group = settings.oneOpen === true ? nodeKey : undefined;

  return (
    <>
      {items.map((item, index) => (
        <details
          key={index}
          className={`np-core-accordion__item ${ITEM}`}
          name={group}
          open={settings.firstOpen === true && index === 0 ? true : undefined}
        >
          <summary className={`np-core-accordion__summary ${SUMMARY}`}>
            {createElement(titleTag, { className: `np-core-accordion__title ${TITLE}` }, item.title)}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-6 flex-none transition-transform duration-200 group-open:rotate-180"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </summary>
          <div className="np-core-accordion__content pb-[1em]">{renderRichText(item.content)}</div>
        </details>
      ))}
      {settings.faqSchema === true && items.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJson(items) }} />
      )}
    </>
  );
}
