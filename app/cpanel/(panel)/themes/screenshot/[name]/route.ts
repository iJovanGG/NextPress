import { readFile } from "node:fs/promises";
import path from "node:path";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { themeScreenshotFile } from "NextPress/addons/managers/listingManager";

// Served here, not through /plugin/*: the themes screen shows inactive themes
// too, and the /plugin/* allow-list holds only active addons' files.
const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export async function GET(
  _request: Request,
  ctx: RouteContext<"/cpanel/themes/screenshot/[name]">
) {
  if (!(await canCurrentUserManageOptions())) {
    return new Response("Not found", { status: 404 });
  }

  const { name } = await ctx.params;
  const file = themeScreenshotFile(name);
  const contentType = file ? CONTENT_TYPES[path.extname(file).toLowerCase()] : undefined;
  if (!file || !contentType) return new Response("Not found", { status: 404 });

  try {
    return new Response(await readFile(file), {
      headers: { "Content-Type": contentType, "Cache-Control": "private, no-cache" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
