import path from "node:path";
import { ServerException } from "NextPress/server-actions/ServerException";
import * as NextNavigation from "next/navigation";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Only the session is stood in for. The stub helper's fetch reaches the real
// dispatcher, which loads a real handler module through the real registry.
const currentUserMock = vi.fn();

vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: () => currentUserMock(),
}));

const { callServerAction, callServerActionDuringRender } = await import("NextPress/server-actions/callServerAction");
const { handleServerAction } = await import("NextPress/server-actions/handleServerAction");
const { callServerActionOnServer } = await import("NextPress/server-actions/callServerActionOnServer");

const ADDON = "acts";
const FIXTURE = path.join(import.meta.dirname, "fixtures/actions.mjs");
const EXPORTS = ["describeOrder", "formEntries", "labelledFormEntries", "waitForGate", "openGate", "failWithException", "failWithCode", "failWithBug", "callNotFound", "callForbidden", "callUnauthorized", "callRedirect", "countCall"];

const handlerOf = (exportName: string) => `file:${FIXTURE};function:${exportName}`;

const SITE = "https://example.test";

function actionRequest(url: string | URL, init?: RequestInit): Request {
  return new Request(new URL(url, SITE), init);
}

// Stands in for the browser, which sends the page origin with every POST.
async function dispatch(url: string | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Origin")) headers.set("Origin", SITE);
  const request = actionRequest(url, { ...init, headers });
  const id = new URL(request.url).pathname.replace(/^\/actions\//, "");
  return handleServerAction(request, id);
}

beforeEach(() => {
  nextpressRegistries.serverActions.unregisterAddon(`plugin:${ADDON}`);
  nextpressRegistries.serverActions.register(
    testAddon(ADDON, { serverActions: EXPORTS.map((name) => ({ id: name, handler: handlerOf(name) })) })
  );
  currentUserMock.mockReset();
  currentUserMock.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(dispatch));
});

afterEach(() => {
  vi.unstubAllEnvs();
  nextpressRegistries.serverActions.unregisterAddon(`plugin:${ADDON}`);
  vi.unstubAllGlobals();
});

test("typed arguments reach the handler, and a Date comes back as a Date", async () => {
  currentUserMock.mockResolvedValue({ userId: "me", userRole: "subscriber" });

  const result = await callServerAction("describeOrder", [{ item: "tea", count: 2 }, new Date("2026-01-01T00:00:00Z")]);

  expect(result).toEqual({
    summary: "2 x tea",
    deliveredAt: new Date("2026-01-02T00:00:00Z"),
    userId: "me",
  });
});

test("a FormData as the only argument", async () => {
  const form = new FormData();
  form.append("title", "Hello");
  form.append("tag", "a");
  form.append("tag", "b");

  const result = await callServerAction("formEntries", [form]);

  expect(result).toEqual([["title", "Hello"], ["tag", "a"], ["tag", "b"]]);
});

test("a FormData as the second argument", async () => {
  const form = new FormData();
  form.append("body", "Hi");

  const result = await callServerAction("labelledFormEntries", ["comment", form]);

  expect(result).toEqual({ label: "comment", entries: [["body", "Hi"]] });
});

test("calls run in parallel: a later call finishes while an earlier one waits", async () => {
  const waiting = callServerAction("waitForGate", ["parallel"]);

  await callServerAction("openGate", ["parallel"]);

  await expect(waiting).resolves.toBe("parallel");
});

test("an ID another addon holds is an activation conflict", () => {
  const rival = testAddon("rival", { serverActions: [{ id: "formEntries", handler: handlerOf("formEntries") }] });

  expect(nextpressRegistries.serverActions.findConflicts(rival)).toEqual([
    'server action "formEntries" is already registered',
  ]);
});

function fetchWithHeaders(headers: Record<string, string>) {
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => dispatch(url, { ...init, headers })));
}

test.each(["development", "production"])("a ServerException keeps its message and code in %s", async (env) => {
  vi.stubEnv("NODE_ENV", env);

  const failure = await callServerAction("failWithException", []).catch((error) => error);

  expect(failure).toBeInstanceOf(ServerException);
  expect(failure).toMatchObject({ message: "Out of stock", code: 409 });
});

test("a ServerException with code 404 is not mistaken for an unknown action", async () => {
  const failure = await callServerAction("failWithCode", [404]).catch((error) => error);

  expect(failure).toBeInstanceOf(ServerException);
  expect(failure).toMatchObject({ message: "Nothing here", code: 404 });
});

test("a ServerException code outside the HTTP error statuses still reaches the caller with its code", async () => {
  const failure = await callServerAction("failWithCode", [1000]).catch((error) => error);
  expect(failure).toBeInstanceOf(ServerException);
  expect(failure).toMatchObject({ message: "Nothing here", code: 1000 });
});

test("another error shows its message and a digest in development, and is logged", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const failure = (await callServerAction("failWithBug", []).catch((error) => error)) as Error & { digest?: string };

  expect(failure).not.toBeInstanceOf(ServerException);
  expect(failure.message).toBe("database password is hunter2");
  expect(failure.digest).toMatch(/\w+/);
  expect(log.mock.calls.flat().join(" ")).toContain(failure.digest);
  log.mockRestore();
});

test("another error is generic in production, with the digest the log holds", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await dispatch("/actions/failWithBug", { method: "POST", body: new FormData() });
  const failure = (await callServerAction("failWithBug", []).catch((error) => error)) as Error & { digest?: string };

  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("hunter2");
  expect(failure.message).not.toContain("hunter2");
  expect(failure.digest).toMatch(/\w+/);
  expect(log.mock.calls.flat().join(" ")).toContain(failure.digest);
  log.mockRestore();
});

test("a network failure rejects the call", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));

  await expect(callServerAction("formEntries", [new FormData()])).rejects.toThrow("Failed to fetch");
});

test("a request from another origin gets 403, and the call rejects", async () => {
  const response = await dispatch("/actions/formEntries", {
    method: "POST",
    body: new FormData(),
    headers: { Origin: "https://evil.test" },
  });
  expect(response.status).toBe(403);

  fetchWithHeaders({ Origin: "https://evil.test" });
  await expect(callServerAction("formEntries", [new FormData()])).rejects.toThrow();
});

test("a request with no Origin gets 403", async () => {
  const request = actionRequest("/actions/formEntries", { method: "POST", body: new FormData() });

  const response = await handleServerAction(request, "formEntries");

  expect(response.status).toBe(403);
});

test("an Origin that is not a URL, such as null from a sandboxed frame, gets 403", async () => {
  const response = await dispatch("/actions/formEntries", {
    method: "POST",
    body: new FormData(),
    headers: { Origin: "null" },
  });

  expect(response.status).toBe(403);
});

test("a body that is not multipart form data gets 400", async () => {
  const response = await dispatch("/actions/formEntries", {
    method: "POST",
    body: "not a form",
    headers: { "Content-Type": "text/plain" },
  });

  expect(response.status).toBe(400);
});

test("a request from the same origin is accepted", async () => {
  fetchWithHeaders({ Origin: "https://example.test" });

  await expect(callServerAction("formEntries", [new FormData()])).resolves.toEqual([]);
});

test("a body over 1 MB gets 413, and the call rejects", async () => {
  const big = new FormData();
  big.append("blob", "x".repeat(1024 * 1024 + 1));

  const response = await dispatch("/actions/formEntries", { method: "POST", body: big });
  expect(response.status).toBe(413);

  await expect(callServerAction("formEntries", [big])).rejects.toThrow();
});

test("an unknown ID gets 404, and the call says to reload the page", async () => {
  const response = await dispatch("/actions/gone", { method: "POST", body: new FormData() });
  expect(response.status).toBe(404);

  await expect(callServerAction("gone", [])).rejects.toThrow(/no longer exists.*reload/i);
});

test("a 404 that is not from the action endpoint does not say to reload the page", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("Not Found", { status: 404 })));

  const failure = await callServerAction("formEntries", []).catch((error: Error) => error);

  expect(failure).toHaveProperty("message", "The server action failed with status 404.");
});

test("a call in the server and a call through the endpoint share one module instance", async () => {
  const first = await callServerActionOnServer("countCall", []);
  const second = await callServerAction("countCall", []);
  const third = await callServerActionOnServer("countCall", []);

  expect([second, third]).toEqual([Number(first) + 1, Number(first) + 2]);
});

test("a call in the server fails for an unknown ID", async () => {
  await expect(callServerActionOnServer("gone", [])).rejects.toThrow(/gone/);
});

test("the SSR flavour of the helper throws during render", () => {
  expect(() => callServerActionDuringRender()).toThrow("a server action cannot run during render");
});

describe("navigation errors", () => {
  const router = { push: vi.fn(), replace: vi.fn() };

  beforeEach(() => {
    router.push.mockReset();
    router.replace.mockReset();
    vi.stubGlobal("window", { location: { pathname: "/shop/tea", search: "?page=2" } });
    globalThis.__NEXTPRESS_ROUTER__ = router as never;
    globalThis.__NEXTPRESS_BUILDER__ = undefined;
    globalThis.__NEXT_NAVIGATION__ = NextNavigation;
    // Next inlines this flag at build time; forbidden() and unauthorized() throw a plain Error while it is off.
    vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
  });

  afterEach(() => {
    globalThis.__NEXTPRESS_ROUTER__ = undefined;
    globalThis.__NEXTPRESS_BUILDER__ = undefined;
  });

  test("notFound() navigates to the Not found page and rejects", async () => {
    await expect(callServerAction("callNotFound", [])).rejects.toThrow();

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/not-found");
  });

  test("forbidden() navigates to the Forbidden page and rejects", async () => {
    await expect(callServerAction("callForbidden", [])).rejects.toThrow();

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/forbidden");
  });

  test("unauthorized() navigates to the login page with the current page in ?next=", async () => {
    await expect(callServerAction("callUnauthorized", [])).rejects.toThrow();

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/login?next=%2Fshop%2Ftea%3Fpage%3D2");
  });

  test("redirect() navigates to its URL with its push type", async () => {
    await expect(callServerAction("callRedirect", ["/thanks?order=1", false])).rejects.toThrow();

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/thanks?order=1");
  });

  test("redirect() keeps the replace type", async () => {
    await expect(callServerAction("callRedirect", ["/thanks", true])).rejects.toThrow();

    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/thanks");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("the page builder marker stops the navigation, and the call still rejects", async () => {
    globalThis.__NEXTPRESS_BUILDER__ = true;

    await expect(callServerAction("callNotFound", [])).rejects.toThrow();

    expect(router.push).not.toHaveBeenCalled();
  });

  test("an empty navigation global is filled before the handler runs", async () => {
    globalThis.__NEXT_NAVIGATION__ = undefined as never;

    await expect(callServerAction("callNotFound", [])).rejects.toThrow();

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/not-found");
  });
});
