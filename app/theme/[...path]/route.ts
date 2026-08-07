import { serveAddonFile } from "NextPress/addons/serveAddonFile";

export async function GET(request: Request, ctx: RouteContext<"/theme/[...path]">) {
  const { path } = await ctx.params;
  return serveAddonFile(request, `/theme/${path.join("/")}`);
}
