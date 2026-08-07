import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { getRequestContext } from "NextPress/request-store/requestStore";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import { testAddon } from "../helpers/testAddon";

// The guards and the database are stood in for. The role registry and the
// request store are real, so the loader runs in the context it is given.
const guards = vi.hoisted(() => ({ builder: true, listUsers: true }));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserUseBuilder: async () => guards.builder,
  canCurrentUserEditPage: async () => true,
  canCurrentUserCreatePageOfType: async () => true,
}));
vi.mock("NextPress/guards/userGuards", () => ({
  canCurrentUserListUsers: async () => (guards.listUsers ? { canCreate: false, canEdit: false, canDelete: false } : undefined),
}));

const users = vi.hoisted(() => ({
  listUsersPaged: vi.fn(),
  findUserRoleById: vi.fn(),
}));
vi.mock("NextPress/db/queries/users", () => users);
vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));

const { loadInitialData } = vi.hoisted(() => ({ loadInitialData: vi.fn() }));
vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData }));

vi.mock("NextPress/page-builder/elements/coreElementData", () => ({
  coreElementData: {
    "core:probe": async () => getRequestContext()?.user?.userId,
    "core:context": async (context: unknown) => context,
    "core:boom": async () => {
      throw new Error("db down");
    },
  },
}));

const { searchSimulationUsers, resolveSimulationRole, getElementInitialData, reportElementFailure } = await import("NextPress/page-builder/actions");

const PAGE: SimulatedPageContext["page"] = {
  title: "",
  slug: "",
  authorId: "",
  pageType: "page",
  status: "draft",
  createdAt: new Date(0),
  meta: {},
};

beforeEach(() => {
  guards.builder = true;
  guards.listUsers = true;
  users.listUsersPaged.mockReset();
  users.findUserRoleById.mockReset();
  nextpressRegistries.roles.unregisterAddon("plugin:sim");
  nextpressRegistries.roles.register(
    testAddon("sim", { roles: [{ name: "sim:author", label: "Author", capabilities: ["edit_own"] }] })
  );
});

test("the user search returns the users of the role with the total", async () => {
  users.listUsersPaged.mockResolvedValue({
    rows: [{ id: "u1", name: "Ada", email: "ada@example.com", roleName: "sim:author", createdAt: new Date(0) }],
    total: 31,
  });

  const found = await searchSimulationUsers("sim:author", "ad", 2);

  expect(found).toEqual({ allowed: true, users: [{ id: "u1", name: "Ada", email: "ada@example.com" }], total: 31 });
  expect(users.listUsersPaged).toHaveBeenCalledWith(expect.objectContaining({ roleName: "sim:author", search: "ad", page: 2 }));
});

test("the user search is refused without ListUsers", async () => {
  guards.listUsers = false;

  expect(await searchSimulationUsers("sim:author", "", 1)).toEqual({ allowed: false, users: [], total: 0 });
  expect(users.listUsersPaged).not.toHaveBeenCalled();
});

test("the user search throws without builder access", async () => {
  guards.builder = false;

  await expect(searchSimulationUsers("sim:author", "", 1)).rejects.toThrow("not authorised");
});

test("a role with a user id resolves to that user id with the role and its capabilities", async () => {
  users.findUserRoleById.mockResolvedValue("sim:author");

  const resolved = await resolveSimulationRole("sim:author", "u1");

  expect(resolved).toEqual({ userId: "u1", role: "sim:author", caps: ["edit_own"] });
});

test("a role without a user id still resolves to the role itself", async () => {
  expect(await resolveSimulationRole("sim:author")).toEqual({ userId: "", role: "sim:author", caps: ["edit_own"] });
});

test("a user who does not hold the role resolves to undefined", async () => {
  users.findUserRoleById.mockResolvedValue("sim:other");

  expect(await resolveSimulationRole("sim:author", "u1")).toBeUndefined();
});

test("a user who does not exist resolves to undefined", async () => {
  users.findUserRoleById.mockResolvedValue(undefined);

  expect(await resolveSimulationRole("sim:author", "ghost")).toBeUndefined();
});

test("a user id without ListUsers resolves to undefined", async () => {
  guards.listUsers = false;
  users.findUserRoleById.mockResolvedValue("sim:author");

  expect(await resolveSimulationRole("sim:author", "u1")).toBeUndefined();
});

test("a role without a user id needs no ListUsers", async () => {
  guards.listUsers = false;

  expect(await resolveSimulationRole("sim:author")).toBeDefined();
});

test("the loader throws for a simulated user id when the caller lacks ListUsers", async () => {
  guards.listUsers = false;
  const simulated: SimulatedPageContext = { page: PAGE, user: { userId: "u1", role: "sim:author", caps: [] } };

  await expect(getElementInitialData("core:probe", {}, simulated)).rejects.toThrow("not authorised");
});

test("the loader runs for a simulated user id when the caller holds ListUsers", async () => {
  const simulated: SimulatedPageContext = { page: PAGE, user: { userId: "u1", role: "sim:author", caps: [] } };

  expect(await getElementInitialData("core:probe", {}, simulated)).toEqual({ failed: false, data: "u1" });
});

test("the loader runs for an empty simulated user id without ListUsers", async () => {
  guards.listUsers = false;
  const simulated: SimulatedPageContext = { page: PAGE, user: { userId: "", role: "sim:author", caps: [] } };

  expect(await getElementInitialData("core:probe", {}, simulated)).toEqual({ failed: false, data: "" });
});

test("a core loader gets the builder document context with an empty route", async () => {
  const result = await getElementInitialData("core:context", { size: 3 });

  expect(result).toEqual({
    failed: false,
    data: { settings: { size: 3 }, params: {}, searchParams: {}, documentContext: "builder" },
  });
});

test("an addon loader gets the builder document context with an empty route", async () => {
  const loaded = testAddon("ctx", {
    pageElements: [{ name: "probe", clientRenderFile: "/test/probe.js", loadData: "file:/probe.mjs;function:load" }],
  });
  nextpressRegistries.elements.register(loaded);
  loadInitialData.mockResolvedValue("loaded");

  try {
    await getElementInitialData("ctx:probe", { size: 3 });
  } finally {
    nextpressRegistries.elements.unregisterAddon(loaded.key);
  }

  expect(loadInitialData).toHaveBeenCalledWith("file:/probe.mjs;function:load", {
    settings: { size: 3 },
    params: {},
    searchParams: {},
    documentContext: "builder",
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("a loader that throws is logged on the server and gives a failure with its message", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const result = await getElementInitialData("core:boom", {});

  expect(result).toEqual({ failed: true, message: "db down" });
  expect(logged).toHaveBeenCalledTimes(1);
  expect(String(logged.mock.calls[0][0])).toContain('element "core:boom"');
  expect(logged.mock.calls[0][1]).toBeInstanceOf(Error);
});

test("in production the failure has no message", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const result = await getElementInitialData("core:boom", {});

  expect(result).toEqual({ failed: true, message: undefined });
  expect(logged).toHaveBeenCalledTimes(1);
});

test("a loader that throws still needs builder access", async () => {
  guards.builder = false;

  await expect(getElementInitialData("core:boom", {})).rejects.toThrow("not authorised");
});

test("a failure report is refused without builder access", async () => {
  guards.builder = false;
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  await expect(reportElementFailure("shop:cart", "cart-1", "boom", "stack")).rejects.toThrow("not authorised");
  expect(logged).not.toHaveBeenCalled();
});

test("a failure report logs one line with the element id, the node key, the message and the stack", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  await reportElementFailure("shop:cart", "cart-1", "boom", "Error: boom\n    at Cart");

  expect(logged).toHaveBeenCalledTimes(1);
  expect(logged).toHaveBeenCalledWith(
    '[nextpress] element "shop:cart" (cart-1) threw: boom\nError: boom\n    at Cart'
  );
});
