import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { repoRoot } from "./lib/repo-root.mjs";

// Compiles app/globals.css to the minified page stylesheet that the registry
// serves. The output is gitignored build output.

const SOURCE_FILE = path.join(repoRoot, "app", "globals.css");
const DEFAULT_OUTPUT_FILE = path.join(repoRoot, "public", "nextpress", "globals.css");

export async function buildGlobals(outputFile = DEFAULT_OUTPUT_FILE) {
  const source = await readFile(SOURCE_FILE, "utf8");
  const plugins = [tailwind({ optimize: { minify: true } })];
  const result = await postcss(plugins).process(source, { from: SOURCE_FILE, to: outputFile });

  await mkdir(path.dirname(outputFile), { recursive: true });
  await writeFile(outputFile, result.css);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildGlobals();
}
