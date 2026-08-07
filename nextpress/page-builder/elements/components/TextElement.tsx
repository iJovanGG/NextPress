import { renderRichText } from "../richTextRenderer";

// The rich text nodes carry no classes of their own, so the content box styles them.
const CONTENT =
  "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h2]:text-[1.5em] [&_h2]:font-semibold [&_h3]:text-[1.25em] [&_h3]:font-semibold [&_h4]:text-[1.1em] [&_h4]:font-semibold [&_blockquote]:border-l-[3px] [&_blockquote]:border-border dark:[&_blockquote]:border-border-dark [&_blockquote]:pl-3 [&_blockquote]:italic [&_a]:text-primary [&_a]:underline";

export default function TextElement({ settings = {} }: { settings?: Record<string, unknown>; [prop: string]: unknown }) {
  return <div className={`np-core-text__content ${CONTENT}`}>{renderRichText(settings.text)}</div>;
}
