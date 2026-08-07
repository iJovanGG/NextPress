import { ALLOWED_TYPES } from "./policy";

// The app mints every key as `YYYY/MM/<uuid>/original<ext>`, so the folder is
// the upload and the leaf says what the object is. Parsing it here rather than
// carrying metadata keeps the R2 event -- which is only ever a key -- enough to
// act on.

export function folderOf(key: string): string {
  return key.slice(0, key.lastIndexOf("/"));
}

export function leafOf(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1);
}

// Only the canonical object triggers work. A variant this worker wrote itself
// lands in the same folder and would otherwise be processed again, forever.
export function isCanonicalObject(key: string): boolean {
  return leafOf(key).startsWith("original.");
}

// The type the app signed for, recovered from the extension it minted. What the
// bytes actually are is sniffed separately; a disagreement is the rejection.
export function claimedTypeOf(key: string): string | undefined {
  const leaf = leafOf(key);
  const extension = leaf.slice(leaf.lastIndexOf("."));

  for (const [mimeType, candidate] of Object.entries(ALLOWED_TYPES)) {
    if (candidate === extension) return mimeType;
  }

  return undefined;
}

export function variantKey(folder: string, label: string, extension: string): string {
  return `${folder}/${label}${extension}`;
}
