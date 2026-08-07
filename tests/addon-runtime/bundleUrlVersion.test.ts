import { afterAll, afterEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { clientBundle } from "NextPress/addon-runtime/slot/clientBundles";
import { getRegisteredElement, registerElement, waitForElement } from "NextPress/addon-runtime/componentRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../helpers/testAddon";

// A bundle registers under its URL path, but the page asks with the versioned URL of its <script>.
const render = () => null;

test("a bundle registered under its path is found by its versioned URL", async () => {
  registerElement("/plugin/v/Box.mjs", render);

  expect(getRegisteredElement("/plugin/v/Box.mjs?v=abc")).toBe(render);
  expect(await waitForElement("/plugin/v/Box.mjs?v=def")).toBe(render);
});

test("a wait on a versioned URL ends when the bundle registers under its path", async () => {
  const waiting = waitForElement("/plugin/v/Late.mjs?v=abc");
  registerElement("/plugin/v/Late.mjs", render);

  expect(await waiting).toBe(render);
});

const buildDir = mkdtempSync(path.join(tmpdir(), "np-ssr-"));
const LOADED_MARK = "__NP_TEST_SERVER_BUILD_LOADED__";

afterEach(() => {
  Reflect.deleteProperty(globalThis, LOADED_MARK);
});

afterAll(() => {
  rmSync(buildDir, { recursive: true, force: true });
});

test("a bundle that throws at load does not stop the next bundle", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const queue = globalThis.__NEXTPRESS__ as { push: (entry: [string, () => typeof render]) => void };

  queue.push(["/plugin/v/Broken.mjs", () => { throw new Error("broken at load"); }]);
  queue.push(["/plugin/v/Fine.mjs", () => render]);

  expect(getRegisteredElement("/plugin/v/Fine.mjs")).toBe(render);
  expect(getRegisteredElement("/plugin/v/Broken.mjs")).toBeUndefined();
  expect(logged).toHaveBeenCalledTimes(1);
  logged.mockRestore();
});

// A server build that marks when its module code runs.
function writeServerBuild(name: string): string {
  const file = path.join(buildDir, `${name}.server.mjs`);
  writeFileSync(file, `globalThis.${LOADED_MARK} = true;\nexport default function ${name}() { return null; }\n`);
  return pathToFileURL(file).href;
}

test("a server component keyed by a versioned URL is found by any version or none", async () => {
  const addon = {
    ...testAddon("v"),
    serverComponents: [{ key: "/plugin/v/Card.mjs?v=abc", url: writeServerBuild("Card") }],
  };
  nextpressRegistries.ssrComponents.register(addon);

  try {
    const bare = nextpressRegistries.ssrComponents.load("/plugin/v/Card.mjs");
    expect(nextpressRegistries.ssrComponents.load("/plugin/v/Card.mjs?v=def")).toBe(bare);
    expect((await bare)?.name).toBe("Card");
  } finally {
    nextpressRegistries.ssrComponents.unregisterAddon(addon.key);
  }
});

test("a server build runs its module code on the first load, not on registration", async () => {
  const addon = {
    ...testAddon("v"),
    serverComponents: [{ key: "/plugin/v/Late.server.mjs", url: writeServerBuild("Late") }],
  };
  nextpressRegistries.ssrComponents.register(addon);

  try {
    expect(Reflect.get(globalThis, LOADED_MARK)).toBeUndefined();
    await nextpressRegistries.ssrComponents.load("/plugin/v/Late.server.mjs");
    expect(Reflect.get(globalThis, LOADED_MARK)).toBe(true);
  } finally {
    nextpressRegistries.ssrComponents.unregisterAddon(addon.key);
  }
});

test("a key with no server build gives no load", () => {
  expect(nextpressRegistries.ssrComponents.load("/plugin/v/None.mjs")).toBeUndefined();
});

test("a client slot gets the versioned URL of its child bundle", () => {
  const diskPath = path.join(process.cwd(), "v-Child.mjs");
  const addon = {
    ...testAddon("v"),
    files: [{ url: "/plugin/v/Child.mjs", diskPath, src: "/plugin/v/Child.mjs?v=abc" }],
  };
  nextpressRegistries.files.register(addon);

  try {
    expect(clientBundle(pathToFileURL(diskPath).href)?.src).toBe("/plugin/v/Child.mjs?v=abc");
  } finally {
    nextpressRegistries.files.unregisterAddon(addon.key);
  }
});
