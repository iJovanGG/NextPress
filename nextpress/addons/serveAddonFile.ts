import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Addons live outside public/, so nothing they ship is served by default. Only
// the files the registry lists are: never options.mjs, the *.server.mjs builds
// or src/.

const CONTENT_TYPES: Record<string, string> = {
  ".mjs": "application/javascript; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

const REVALIDATE = "public, max-age=0, must-revalidate";
const FOREVER = "public, max-age=31536000, immutable";

// A versioned URL names one content: a change gives a new v. Outside production a
// file changes while the server runs and its v does not, so it is revalidated there.
function cacheControl(request: Request): string {
  const versioned = new URL(request.url).searchParams.has("v");
  return versioned && process.env.NODE_ENV === "production" ? FOREVER : REVALIDATE;
}

// HTTP dates have whole seconds, so the file time is cut to whole seconds too.
// A date that cannot be read is false.
function unchangedSince(request: Request, modified: Date): boolean {
  const since = Date.parse(request.headers.get("If-Modified-Since") ?? "");
  const modifiedSeconds = Math.floor(modified.getTime() / 1000) * 1000;
  return modifiedSeconds <= since;
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

export async function serveAddonFile(request: Request, url: string): Promise<Response> {
  const diskPath = nextpressRegistries.files.diskPath(url);
  if (!diskPath) return notFound();

  try {
    const stats = await stat(diskPath);
    if (!stats.isFile()) return notFound();

    const cacheHeaders = {
      "Last-Modified": stats.mtime.toUTCString(),
      "Cache-Control": cacheControl(request),
    };
    if (unchangedSince(request, stats.mtime)) return new Response(null, { status: 304, headers: cacheHeaders });

    const stream = Readable.toWeb(createReadStream(diskPath)) as ReadableStream<Uint8Array>;

    return new Response(stream, {
      headers: {
        "Content-Type":
          CONTENT_TYPES[path.extname(diskPath).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": String(stats.size),
        ...cacheHeaders,
      },
    });
  } catch {
    return notFound();
  }
}
