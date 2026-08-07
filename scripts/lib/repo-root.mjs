import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// Tailwind reads paths with forward slashes, also on Windows.
export const toPosix = (file) => file.split(path.sep).join("/");
