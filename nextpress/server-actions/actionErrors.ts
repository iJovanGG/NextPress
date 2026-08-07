import { createHash } from "node:crypto";
import { ServerException } from "NextPress/server-actions/ServerException";
import { navigationTarget, type NavigationTarget } from "NextPress/server-actions/navigationErrors";

// The error object of an error response, encoded with devalue.
export type ActionErrorPayload =
  | { kind: "exception"; message: string; code: number }
  | { kind: "error"; message?: string; digest: string }
  | ({ kind: "navigation" } & NavigationTarget)
  | { kind: "unknownAction" };

export interface ActionErrorResponse {
  status: number;
  payload: ActionErrorPayload;
}

function digestOf(error: unknown): string {
  const text = error instanceof Error ? `${error.message}\n${error.stack}` : String(error);
  return createHash("sha256").update(text).digest("hex").slice(0, 10);
}

// The payload keeps the real code; the HTTP status must be one `new Response` accepts.
function httpStatusOf(code: number): number {
  const isErrorStatus = Number.isInteger(code) && code >= 400 && code <= 599;
  return isErrorStatus ? code : 500;
}

function exceptionResponse(error: ServerException): ActionErrorResponse {
  return { status: httpStatusOf(error.code), payload: { kind: "exception", message: error.message, code: error.code } };
}

// Logs the full error under the digest the browser receives.
function unexpectedErrorResponse(error: unknown): ActionErrorResponse {
  const digest = digestOf(error);
  console.error(`[nextpress] server action failed (digest ${digest}):`, error);

  const message = error instanceof Error ? error.message : String(error);
  const shownMessage = process.env.NODE_ENV === "production" ? undefined : message;
  return { status: 500, payload: { kind: "error", message: shownMessage, digest } };
}

// A navigation is a normal response to the browser, so the status is 200.
function navigationResponse(target: NavigationTarget): ActionErrorResponse {
  return { status: 200, payload: { kind: "navigation", ...target } };
}

// The ID is not registered: the page was built before a recompile or a deactivation.
export function unknownActionResponse(): ActionErrorResponse {
  return { status: 404, payload: { kind: "unknownAction" } };
}

export function actionErrorResponse(error: unknown): ActionErrorResponse {
  const target = navigationTarget(error);
  if (target) return navigationResponse(target);
  if (error instanceof ServerException) return exceptionResponse(error);
  return unexpectedErrorResponse(error);
}
