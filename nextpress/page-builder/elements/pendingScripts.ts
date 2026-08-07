import { Parser } from "htmlparser2";

// Scripts the page parser would run are made inert, so the client component
// runs each one, once, in order.
export const PENDING_SCRIPT_TYPE = "text/np-pending";

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function pendingOpenTag(attributes: Record<string, string>): string {
  let tag = `<script type="${PENDING_SCRIPT_TYPE}"`;
  for (const [name, value] of Object.entries(attributes)) {
    const key = name.toLowerCase() === "type" ? "data-np-type" : name;
    tag += ` ${key}="${escapeAttribute(value)}"`;
  }
  return `${tag}>`;
}

// Only the open tags of real script elements are rewritten; comments, text and
// attribute values that merely look like scripts stay as written.
export function deferScripts(code: string): string {
  const edits: { start: number; end: number; tag: string }[] = [];
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name !== "script") return;
      edits.push({ start: parser.startIndex, end: parser.endIndex, tag: pendingOpenTag(attributes) });
    },
  });
  parser.end(code);

  let result = code;
  for (const { start, end, tag } of edits.reverse()) {
    result = result.slice(0, start) + tag + result.slice(end + 1);
  }
  return result;
}
