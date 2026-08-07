const MAX_LABEL = 4;

// Letters and digits only: the text goes straight into the SVG code.
function labelOf(extension: string): string {
  return extension.replace(/[^a-z0-9]/gi, "").slice(0, MAX_LABEL).toUpperCase();
}

// What follows the last dot, or nothing for a name with no dot.
export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1);
}

// A file page with its extension cut out of a label bar, in currentColor. The
// mask id carries the label, so two icons with the same id also have the same
// mask.
export function fileIconSvg(extension: string): string {
  const label = labelOf(extension);
  const fontSize = label.length > 3 ? 82 : 124;
  const baseline = 350 + fontSize * 0.36;

  const mask = label
    ? `<mask id="file-icon-${label}"><rect x="0" y="0" width="512" height="512" fill="#fff"/><text x="224" y="${baseline}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fontSize}" fill="#000">${label}</text></mask>`
    : "";
  const bar = label
    ? `<rect x="48" y="262" width="352" height="176" rx="26" fill="currentColor" mask="url(#file-icon-${label})"/>`
    : "";

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true">` +
    mask +
    `<path d="M144 15H330L448 133V449a48 48 0 0 1-48 48H144a48 48 0 0 1-48-48V63a48 48 0 0 1 48-48Z" fill="none" stroke="currentColor" stroke-width="30" stroke-linejoin="round"/>` +
    `<path d="M330 15L448 133H378a48 48 0 0 1-48-48Z" fill="currentColor"/>` +
    bar +
    `</svg>`
  );
}
