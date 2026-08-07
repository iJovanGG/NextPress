import { createHash } from "node:crypto";

// The v query of a file URL: it changes when any of the contents changes, so the
// browser gets the new file. The contents are hashed in the given order.
export function contentHash(contents: (string | Buffer)[]): string {
  const hash = createHash("sha256");
  for (const content of contents) hash.update(content);
  return hash.digest("hex").slice(0, 10);
}
