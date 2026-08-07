import { stripJavaScript } from "NextPress/sanitize/markup";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { deferScripts } from "../pendingScripts";
import HtmlContent from "./HtmlContent";

// No hooks and no builder twin: the canvas shows the markup without its
// JavaScript, the live page runs it.
export default function HtmlElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const code = typeof settings.code === "string" ? settings.code : "";

  if (documentContext === "builder") {
    if (!code.trim()) {
      return (
        <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
          Add HTML code
        </div>
      );
    }
    const { html, removed } = stripJavaScript(code);
    return (
      <>
        <div className="np-core-html__content flow-root" dangerouslySetInnerHTML={{ __html: html }} />
        {removed && <p className="np-core-html__notice m-0 px-2 py-1 text-xs opacity-70">Scripts run on the live page</p>}
      </>
    );
  }

  if (!code.trim()) return null;
  return <HtmlContent html={deferScripts(code)} />;
}
