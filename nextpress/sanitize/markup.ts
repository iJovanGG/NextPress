import sanitizeHtml from "sanitize-html";

// sanitize-html runs on a parser with no DOM, so the server render and the
// browser share these rule sets.

const SVG_TAGS = [
  "svg", "g", "defs", "symbol", "use", "title", "desc", "path", "rect", "circle", "ellipse", "line",
  "polyline", "polygon", "text", "tspan", "textPath", "linearGradient", "radialGradient", "stop",
  "pattern", "clipPath", "mask", "marker", "filter", "feBlend", "feColorMatrix", "feComposite",
  "feFlood", "feGaussianBlur", "feMerge", "feMergeNode", "feOffset", "feDropShadow", "image",
];

const SVG_ATTRIBUTES = [
  "xmlns", "xmlns:xlink", "viewBox", "preserveAspectRatio", "width", "height", "x", "y", "x1", "x2",
  "y1", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "id", "class", "role",
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity",
  "clip-path", "clip-rule", "mask", "filter", "marker-start", "marker-mid", "marker-end",
  "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod",
  "fx", "fy", "patternUnits", "patternTransform", "clipPathUnits", "maskUnits", "maskContentUnits",
  "markerWidth", "markerHeight", "markerUnits", "refX", "refY", "orient", "font-family",
  "font-size", "font-weight", "text-anchor", "dominant-baseline", "letter-spacing", "dx", "dy",
  "textLength", "lengthAdjust", "startOffset", "vector-effect", "color", "display", "visibility",
  "in", "in2", "result", "mode", "operator", "type", "values", "stdDeviation", "flood-color",
  "flood-opacity", "k1", "k2", "k3", "k4", "href", "xlink:href",
];

const REFERENCE_ATTRIBUTES = ["href", "xlink:href"];

// A url() that points outside the document would load a remote file.
const EXTERNAL_URL = /url\(\s*["']?\s*(?!#)/i;

function allowedSvgAttributes(attribs: Record<string, string>): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(attribs)) {
    if (REFERENCE_ATTRIBUTES.includes(name) && !value.trim().startsWith("#")) continue;
    if (EXTERNAL_URL.test(value)) continue;
    kept[name] = value;
  }
  return kept;
}

const SVG_CACHE_LIMIT = 500;

// Sanitized SVG by its source, least recently used first.
// Pinned on globalThis because each module graph gets its own copy of this module.
declare global {
  var __NEXTPRESS_SVG_CACHE__: Map<string, string> | undefined;
}

const svgCache = (globalThis.__NEXTPRESS_SVG_CACHE__ ??= new Map<string, string>());

export function sanitizeSvg(code: string): string {
  const hit = svgCache.get(code);
  if (hit !== undefined) {
    svgCache.delete(code);
    svgCache.set(code, hit);
    return hit;
  }

  const clean = sanitizeSvgSource(code);
  if (svgCache.size >= SVG_CACHE_LIMIT) svgCache.delete(svgCache.keys().next().value as string);
  svgCache.set(code, clean);
  return clean;
}

// Case matters in SVG: the parser runs in XML mode so `viewBox` survives.
function sanitizeSvgSource(code: string): string {
  return sanitizeHtml(code, {
    allowedTags: SVG_TAGS,
    allowedAttributes: { "*": SVG_ATTRIBUTES },
    nonTextTags: ["script", "style", "foreignObject"],
    parser: { xmlMode: true, lowerCaseTags: false, lowerCaseAttributeNames: false },
    transformTags: {
      "*": (tagName, attribs) => ({ tagName, attribs: allowedSvgAttributes(attribs) }),
    },
  });
}

// Browsers ignore whitespace and control characters anywhere in a URL scheme.
const SCRIPT_URL = /^(javascript|vbscript):/i;

function isScriptUrl(value: string): boolean {
  return SCRIPT_URL.test(value.replace(/[\u0000- \u007f-\u009f]/g, ""));
}

// Keeps all markup except scripts, event handlers and javascript: URLs, and
// reports whether it dropped any.
export function stripJavaScript(code: string): { html: string; removed: boolean } {
  let removed = false;
  const html = sanitizeHtml(code, {
    allowedTags: false,
    allowedAttributes: false,
    allowedSchemesAppliedToAttributes: [],
    nonTextTags: ["textarea", "option", "xmp"],
    allowVulnerableTags: true,
    transformTags: {
      "*": (tagName, attribs) => {
        const kept: Record<string, string> = {};
        for (const [name, value] of Object.entries(attribs)) {
          if (/^on/i.test(name) || name.toLowerCase() === "srcdoc" || isScriptUrl(value)) {
            removed = true;
            continue;
          }
          kept[name] = value;
        }
        return { tagName, attribs: kept };
      },
    },
    exclusiveFilter: (frame) => {
      if (frame.tag.toLowerCase() !== "script") return false;
      removed = true;
      return true;
    },
  });
  return { html, removed };
}

// True when the code is exactly one <svg> element and nothing else.
export function isSingleSvg(code: string): boolean {
  const clean = sanitizeSvg(code).trim();
  if (!clean.startsWith("<svg")) return false;
  let depth = 0;
  for (const tag of clean.matchAll(/<(\/?)svg\b[^>]*?(\/?)>/g)) {
    if (tag[1]) depth--;
    else if (!tag[2]) depth++;
    const end = tag.index + tag[0].length;
    if (depth === 0) return end === clean.length;
  }
  return false;
}
