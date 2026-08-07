import { parse } from "devalue";
import { ServerException } from "NextPress/server-actions/ServerException";
import { encodeActionArguments } from "NextPress/server-actions/actionArguments";
import type { ActionErrorPayload } from "NextPress/server-actions/actionErrors";

const SERVER_ACTION_PREFIX = "/actions";
export const ACTION_ERROR_HEADER = "x-nextpress-action-error";

const GENERIC_ERROR_MESSAGE = "An error occurred in the server action. Check the server logs for details.";
const RELOAD_MESSAGE = "This server action no longer exists. Reload the page.";

type DigestError = Error & { digest?: string };

function errorFromPayload(payload: ActionErrorPayload): Error {
  if (payload.kind === "exception") return new ServerException(payload.message, payload.code);
  if (payload.kind === "navigation") return new Error(`The server action navigated to ${payload.url}.`);
  if (payload.kind === "unknownAction") return new Error(RELOAD_MESSAGE);

  const error: DigestError = new Error(payload.message ?? GENERIC_ERROR_MESSAGE);
  error.digest = payload.digest;
  return error;
}

// The builder canvas never navigates: leaving would drop the admin's unsaved changes.
function canNavigate(): boolean {
  return !globalThis.__NEXTPRESS_BUILDER__ && globalThis.__NEXTPRESS_ROUTER__ !== undefined;
}

// A 401 sends the user to the login page, which returns them to the current page.
function withReturnPath(loginUrl: string): string {
  const current = window.location.pathname + window.location.search;
  return `${loginUrl}?next=${encodeURIComponent(current)}`;
}

function navigate(payload: Extract<ActionErrorPayload, { kind: "navigation" }>): void {
  if (!canNavigate()) return;

  const url = payload.returnToPage ? withReturnPath(payload.url) : payload.url;
  const router = globalThis.__NEXTPRESS_ROUTER__!;
  if (payload.type === "replace") router.replace(url);
  else router.push(url);
}

// Undefined when the response carries no action error payload.
async function errorPayloadOf(response: Response): Promise<ActionErrorPayload | undefined> {
  if (!response.headers.has(ACTION_ERROR_HEADER)) return undefined;
  try {
    return parse(await response.text());
  } catch {
    return undefined;
  }
}

function errorWithoutPayload(response: Response): Error {
  return new Error(`The server action failed with status ${response.status}.`);
}

// What a compiled server action stub calls in the browser.
export async function callServerAction(id: string, args: unknown[]): Promise<unknown> {
  const response = await fetch(`${SERVER_ACTION_PREFIX}/${id}`, {
    method: "POST",
    body: encodeActionArguments(args),
  });

  if (response.headers.has(ACTION_ERROR_HEADER) || !response.ok) {
    const payload = await errorPayloadOf(response);
    if (payload?.kind === "navigation") navigate(payload);
    throw payload ? errorFromPayload(payload) : errorWithoutPayload(response);
  }
  return parse(await response.text());
}

// The SSR flavour of a stub calls this one: the browser is the only place an action call can start.
export function callServerActionDuringRender(): never {
  throw new Error(
    "NextPress: a server action cannot run during render. Call it from an event handler or an effect."
  );
}
