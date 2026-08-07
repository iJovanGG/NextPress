import { logoutUser } from "NextPress/authentication/logoutUser";

// POST, never GET: Next prefetches links, and a GET would sign the user out on
// hover -- the same reasoning as app/cpanel/migrate/route.ts.
export async function POST(): Promise<Response> {
  let result: Response;
  try {
    result = await logoutUser();
  } catch (error) {
    console.error("[nextpress] logout failed", error);
    return Response.json({ error: "the request failed" }, { status: 500 });
  }

  const setCookie = result.headers.get("set-cookie");

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      ...(setCookie ? { "set-cookie": setCookie } : {}),
    },
  });
}
