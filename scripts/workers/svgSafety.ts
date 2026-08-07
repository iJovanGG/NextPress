// A browser runs the script of an SVG that is opened as a page, so this scans the whole file.
// Plain linear regexes keep it inside the 10 ms CPU limit of a free plan, at MAX_SVG_BYTES.

const NAME_PREFIX = String.raw`(?:[^\s<>:/]+:)?`;

const ACTIVE_CONTENT: Array<[string, RegExp]> = [
  ["a script tag", new RegExp(String.raw`<\s*${NAME_PREFIX}script\b`, "i")],
  ["an embedded document", new RegExp(String.raw`<\s*${NAME_PREFIX}(?:foreignObject|iframe|embed|object)\b`, "i")],
  // They can switch an href to a javascript: URL after the file has loaded.
  ["an animation of an attribute", new RegExp(String.raw`<\s*${NAME_PREFIX}(?:animate|set)\b`, "i")],
  ["an event attribute", /[\s"'/]on[a-z]+\s*=/i],
  ["a javascript: URL", /j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i],
  // An entity can spell a blocked word out of character codes.
  ["a numeric entity", /&#/],
  // The inner section of a DOCTYPE can declare entities and default attributes, and the browser applies
  // them after this scan. A plain DOCTYPE declares nothing, so it passes.
  ["an ENTITY or ATTLIST declaration", /<!(?:ENTITY|ATTLIST)/i],
  ["a DOCTYPE with an inner section", /<!DOCTYPE[^<>[]*\[/i],
  ["a data URL of HTML", /data:\s*text\/html/i],
  // An XSLT transform can build a script element that no pattern above sees.
  ["an XSLT stylesheet", /<\?xml-stylesheet|www\.w3\.org\/1999\/XSL\/Transform/i],
];

export function activeSvgContent(svg: string): string | null {
  for (const [reason, pattern] of ACTIVE_CONTENT) {
    if (pattern.test(svg)) return reason;
  }
  return null;
}

// A UTF-16 file shows no readable tag to a text scan, and no logo needs it.
export function activeSvgBytes(bytes: Uint8Array): string | null {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return "text that is not UTF-8";
  }

  if (text.includes("\0")) return "a NUL character";
  return activeSvgContent(text);
}
