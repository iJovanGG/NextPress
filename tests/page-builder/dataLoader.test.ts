import { beforeEach, expect, test, vi } from "vitest";
import { loadInitialData } from "NextPress/page-builder/registry/dataLoader";

const { loadAddonFunction, MissingAddonExportError } = vi.hoisted(() => ({
  loadAddonFunction: vi.fn(),
  MissingAddonExportError: class extends Error {
    constructor(readonly functionName: string) {
      super(`no function export "${functionName}"`);
    }
  },
}));
vi.mock("NextPress/addon-runtime/loadAddonFunction", () => ({ loadAddonFunction, MissingAddonExportError }));

const SOURCE = "file:/loader.mjs;function:load";
const context = { settings: {}, params: {}, searchParams: {}, documentContext: "live" as const };

beforeEach(() => {
  loadAddonFunction.mockReset();
});

test("a loader gives its data", async () => {
  loadAddonFunction.mockResolvedValue(async () => ({ rows: 2 }));

  expect(await loadInitialData(SOURCE, context)).toEqual({ rows: 2 });
});

test("a loader that throws is a failure, not no data", async () => {
  loadAddonFunction.mockResolvedValue(async () => {
    throw new Error("db down");
  });

  await expect(loadInitialData(SOURCE, context)).rejects.toThrow("db down");
});

test("a missing export is a failure that names the function", async () => {
  loadAddonFunction.mockImplementation(() => {
    throw new MissingAddonExportError("load");
  });

  await expect(loadInitialData(SOURCE, context)).rejects.toThrow('has no function "load"');
});

test("a source in the wrong format is a failure", async () => {
  await expect(loadInitialData("nonsense", context)).rejects.toThrow("must be");
});
