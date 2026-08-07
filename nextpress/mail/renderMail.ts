import type { MailContent } from "./types";

// A source, not a RegExp: a global regex carries lastIndex between uses.
export const MAIL_TOKEN_PATTERN = "\\{\\{([A-Za-z_][A-Za-z0-9_]*)\\}\\}";

const TOKEN = new RegExp(MAIL_TOKEN_PATTERN, "g");

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

// The distinct {{tokens}} used across the given texts.
export function mailTokens(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(TOKEN)) found.add(match[1]);
  }
  return [...found];
}

export function undeclaredTokens(
  mailFields: string[],
  ...texts: string[]
): string[] {
  const declared = new Set(mailFields);
  return mailTokens(...texts).filter((token) => !declared.has(token));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fill(
  text: string,
  params: Record<string, string>,
  encode: (value: string) => string
): string {
  return text.replace(TOKEN, (_token, field: string) =>
    Object.hasOwn(params, field) ? encode(params[field]) : ""
  );
}

// Throws on a declared field with no param and on a param nothing declares, so
// a typo in a caller fails loudly instead of sending a blank.
export function renderMail(
  template: { mailFields: string[]; subject: string; content: MailContent },
  params: Record<string, string>
): RenderedMail {
  const missing = template.mailFields.filter(
    (field) => !Object.hasOwn(params, field)
  );
  if (missing.length > 0) {
    throw new Error(`Mail params missing: ${missing.join(", ")}`);
  }

  const declared = new Set(template.mailFields);
  const extra = Object.keys(params).filter((param) => !declared.has(param));
  if (extra.length > 0) {
    throw new Error(`Mail params not declared: ${extra.join(", ")}`);
  }

  const plain = (value: string) => value;
  return {
    subject: fill(template.subject, params, plain),
    html: fill(template.content.html, params, escapeHtml),
    text: fill(template.content.text, params, plain),
  };
}
