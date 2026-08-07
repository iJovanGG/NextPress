import { handleServerAction } from "NextPress/server-actions/handleServerAction";

export async function POST(request: Request, ctx: RouteContext<"/actions/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  return handleServerAction(request, id);
}
