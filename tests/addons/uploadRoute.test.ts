import { existsSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";

// The log line reads the signed-in user, which needs the auth setup; the route test does not.
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));
vi.mock("NextPress/db/client", () => ({ db: {} }));

const guards = vi.hoisted(() => ({ canCurrentUserManageOptions: vi.fn(async () => true) }));
vi.mock("NextPress/guards/sectionGuards", () => guards);

const upload = vi.hoisted(() => ({
  MAX_ZIP_BYTES: 10,
  zipTooLargeMessage: "The zip is larger than 10 bytes",
  uploadAddon: vi.fn(async (..._args: unknown[]) => ({ ok: true as boolean, addon: { name: "shop" } })),
}));
vi.mock("NextPress/addons/managers/uploadManager", () => upload);

const { POST } = await import("../../app/cpanel/addons/upload/route");

beforeEach(() => {
  guards.canCurrentUserManageOptions.mockReset().mockResolvedValue(true);
  upload.uploadAddon.mockReset().mockResolvedValue({ ok: true, addon: { name: "shop" } });
});

function post(query: string, body: string | null = "12345") {
  return POST(new Request(`http://localhost/cpanel/addons/upload?${query}`, { method: "POST", body }));
}

test("a user who cannot manage options gets 404 and nothing is read or stored", async () => {
  guards.canCurrentUserManageOptions.mockResolvedValue(false);

  expect((await post("type=plugin")).status).toBe(404);
  expect(upload.uploadAddon).not.toHaveBeenCalled();
});

test("a type that is not plugin or theme gets 400", async () => {
  expect((await post("type=widget")).status).toBe(400);
  expect((await post("")).status).toBe(400);
  expect(upload.uploadAddon).not.toHaveBeenCalled();
});

test("a request without a body gets 400", async () => {
  expect((await post("type=plugin", null)).status).toBe(400);
});

test("a body over the limit gets 413 and is not passed on", async () => {
  const response = await post("type=plugin", "x".repeat(50));

  expect(response.status).toBe(413);
  expect(await response.json()).toEqual({ ok: false, error: "The zip is larger than 10 bytes" });
  expect(upload.uploadAddon).not.toHaveBeenCalled();
});

test("a good upload passes the type, the file and the override, and returns the result", async () => {
  const response = await post("type=theme&override=1");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, addon: { name: "shop" } });
  expect(upload.uploadAddon).toHaveBeenCalledWith("theme", expect.any(String), { override: true });
});

test("the override is off unless the query says 1", async () => {
  await post("type=plugin&override=0");

  expect(upload.uploadAddon).toHaveBeenCalledWith("plugin", expect.any(String), { override: false });
});

test("a reject reason comes back as 422", async () => {
  upload.uploadAddon.mockResolvedValue({ ok: false, error: "Bad zip" } as never);

  const response = await post("type=plugin");

  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ ok: false, error: "Bad zip" });
});

test("the temp file is deleted after a good upload and after a failure", async () => {
  await post("type=plugin");
  const goodPath = upload.uploadAddon.mock.calls[0][1] as string;
  expect(existsSync(goodPath)).toBe(false);

  vi.spyOn(console, "error").mockImplementation(() => {});
  upload.uploadAddon.mockRejectedValue(new Error("boom"));
  const response = await post("type=plugin");
  const failedPath = upload.uploadAddon.mock.calls[1][1] as string;

  expect(response.status).toBe(500);
  expect(existsSync(failedPath)).toBe(false);
});
