import { serveAddonFile } from "NextPress/addons/serveAddonFile";

export async function GET(request: Request, ctx: RouteContext<"/plugin/[...path]">) {
  const { path } = await ctx.params;
  return serveAddonFile(request, `/plugin/${path.join("/")}`);
}
