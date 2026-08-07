import { stringify } from "devalue";
import { loadAddonFunction } from "NextPress/addon-runtime/loadAddonFunction";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { runWithRequest } from "NextPress/request-store/requestStore";
import { currentRequestUser } from "NextPress/request-store/requestUser";
import { actionErrorResponse, unknownActionResponse, type ActionErrorResponse } from "NextPress/server-actions/actionErrors";
import { ACTION_ERROR_HEADER } from "NextPress/server-actions/callServerAction";
import { ensureNavigationGlobal } from "NextPress/server-actions/navigationErrors";
import { decodeActionArguments } from "NextPress/server-actions/actionArguments";

type ServerActionHandler = (...args: unknown[]) => unknown;

const DEVALUE_CONTENT_TYPE = "application/devalue+json";
const MAX_BODY_BYTES = 1024 * 1024;

// The stub runs in a browser, which always sends Origin with a POST.
function hasForeignOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  // An Origin that is not a URL, such as "null" from a sandboxed frame, cannot match the host.
  if (!URL.canParse(origin)) return true;

  const host = request.headers.get("host") ?? new URL(request.url).host;
  return new URL(origin).host !== host;
}

// Reads at most MAX_BODY_BYTES; undefined means the body is larger.
async function readLimitedBody(request: Request): Promise<Uint8Array | undefined> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return undefined;
  if (!request.body) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Undefined when the body is not form data.
async function readFormData(request: Request, body: Uint8Array): Promise<FormData | undefined> {
  const contentType = request.headers.get("content-type") ?? "";
  const response = new Response(body as BodyInit, { headers: { "Content-Type": contentType } });
  try {
    return await response.formData();
  } catch {
    return undefined;
  }
}

function devalueResponse(value: unknown, status: number, isError = false): Response {
  const headers: Record<string, string> = { "Content-Type": DEVALUE_CONTENT_TYPE };
  if (isError) headers[ACTION_ERROR_HEADER] = "1";
  return new Response(stringify(value), { status, headers });
}

function errorResponse({ status, payload }: ActionErrorResponse): Response {
  return devalueResponse(payload, status, true);
}

function runHandler(handler: ServerActionHandler, args: unknown[], user: Awaited<ReturnType<typeof currentRequestUser>>) {
  const context = { requestId: crypto.randomUUID(), user, data: {} };
  return runWithRequest(context, () => handler(...args));
}

async function runAction(action: { handler: string }, form: FormData): Promise<Response> {
  try {
    ensureNavigationGlobal();
    const handler = await loadAddonFunction<ServerActionHandler>(action.handler);
    const args = decodeActionArguments(form);
    const user = await currentRequestUser();
    const result = await runHandler(handler, args, user);
    return devalueResponse(result, 200);
  } catch (error) {
    return errorResponse(actionErrorResponse(error));
  }
}

// Dispatches POST /actions/<id>.
export async function handleServerAction(request: Request, id: string): Promise<Response> {
  if (hasForeignOrigin(request)) return new Response("forbidden origin", { status: 403 });

  const body = await readLimitedBody(request);
  if (!body) return new Response("body too large", { status: 413 });

  const action = nextpressRegistries.serverActions.get(id);
  if (!action) return errorResponse(unknownActionResponse());

  const form = await readFormData(request, body);
  if (!form) return new Response("body is not form data", { status: 400 });

  return runAction(action, form);
}
