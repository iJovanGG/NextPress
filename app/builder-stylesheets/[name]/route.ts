import { serveBuilderStylesheet } from "NextPress/page-builder/builder-stylesheets/builderStylesheetCache";

export async function GET(_request: Request, ctx: RouteContext<"/builder-stylesheets/[name]">) {
  const { name } = await ctx.params;
  return serveBuilderStylesheet(name);
}
