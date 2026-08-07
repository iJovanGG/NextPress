import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { CONVERTER_VERSION } from "./canvasStylesheetTransform";

// The converted canvas stylesheets, one file per key. Outside public/, because
// `next start` serves only the public/ files that existed at its start.

const FILE_NAME = /^[0-9a-f]{32}\.css$/;

const cacheDir = () => path.join(process.cwd(), "temp", "builder-stylesheets");

const hashKey = (...parts: string[]) => createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 32);

export const stylesheetKey = (url: string, hash: string) => hashKey(CONVERTER_VERSION, url, hash);

// For CSS text with no URL: a changed text gives a new key.
export const contentKey = (css: string) => hashKey(CONVERTER_VERSION, "content", css);

// `rootKey` is the key of the top-level stylesheet, `media` the conditions of
// the import, outermost first.
export const importKey = (url: string, rootKey: string, media: string[]) =>
  hashKey(CONVERTER_VERSION, url, rootKey, ...media);

const routeUrl = (key: string) => `/builder-stylesheets/${key}.css`;

export interface ConvertedCss {
  css: string;
  // An import of the tree failed to load.
  partial: boolean;
}

export interface StylesheetFile {
  url: string;
  partial: boolean;
}

const inFlight = new Map<string, Promise<StylesheetFile | undefined>>();

// The file of the key, which `convert` makes on a miss, or undefined. One task
// per key: every caller during a task gets its result.
export function ensureStylesheetFile(
  key: string,
  convert: () => Promise<ConvertedCss | undefined>
): Promise<StylesheetFile | undefined> {
  let task = inFlight.get(key);
  if (!task) {
    task = generate(key, convert).finally(() => inFlight.delete(key));
    inFlight.set(key, task);
  }
  return task;
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function generate(
  key: string,
  convert: () => Promise<ConvertedCss | undefined>
): Promise<StylesheetFile | undefined> {
  // Outside production a stylesheet file changes while the server runs, and its key does not.
  if (process.env.NODE_ENV === "production" && (await exists(path.join(cacheDir(), `${key}.css`)))) {
    return { url: routeUrl(key), partial: false };
  }

  const converted = await convert();
  if (converted === undefined) return undefined;

  // A partial file is not kept under its key, so the next builder load tries the failed import again.
  const name = converted.partial ? hashKey(converted.css) : key;
  return (await write(name, converted.css)) ? { url: routeUrl(name), partial: converted.partial } : undefined;
}

async function write(key: string, css: string): Promise<boolean> {
  const file = path.join(cacheDir(), `${key}.css`);
  // A rename is atomic, so no reader sees a half written file.
  const temporary = path.join(cacheDir(), `${randomUUID()}.tmp`);
  try {
    await mkdir(cacheDir(), { recursive: true });
    await writeFile(temporary, css);
    await rename(temporary, file);
    return true;
  } catch (error) {
    await rm(temporary, { force: true });
    // Windows refuses a rename onto a file that another process just wrote.
    if (await exists(file)) return true;
    console.warn(`[nextpress] the builder stylesheet ${key}.css could not be written`, error);
    return false;
  }
}

// The number of files deleted. A missing folder is an empty cache.
export async function purgeStylesheetCache(): Promise<number> {
  let names: string[];
  try {
    names = await readdir(cacheDir());
  } catch {
    return 0;
  }
  await Promise.all(names.map((name) => rm(path.join(cacheDir(), name), { force: true })));
  return names.length;
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

export async function serveBuilderStylesheet(name: string): Promise<Response> {
  if (!FILE_NAME.test(name)) return notFound();
  try {
    return new Response(await readFile(path.join(cacheDir(), name)), {
      headers: {
        "Content-Type": "text/css; charset=utf-8",
        // The content of a name never changes.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return notFound();
  }
}
