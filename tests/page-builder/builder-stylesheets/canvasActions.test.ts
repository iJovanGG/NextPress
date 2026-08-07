import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { testAddon } from "../../helpers/testAddon";

const guard = vi.hoisted(() => ({ allowed: true }));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({ getSiteOption: async (_key: string, fallback: unknown) => fallback }));
vi.mock("NextPress/guards/pageGuards", () => ({ canCurrentUserUseBuilder: async () => guard.allowed }));

const { getCanvasStylesheetsOn } = await import("NextPress/page-builder/builder-stylesheets/canvasActions");

const page: SimulatedPageContext["page"] = {
  title: "Home",
  slug: "home",
  authorId: "u1",
  pageType: "page",
  status: "draft",
  createdAt: new Date(0),
  meta: {},
};

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-canvas-actions-"));
  const files = ["member", "editor", "static"].map((name) => {
    const diskPath = path.join(dir, `${name}.css`);
    writeFileSync(diskPath, `.${name} { color: red }`);
    return { url: `/plugin/u/${name}.css`, diskPath };
  });
  const addon = {
    ...testAddon("u", {
      stylesheets: [
        { name: "fixed", location: "client", type: "static", url: "/plugin/u/static.css" },
        {
          name: "member",
          location: "client",
          type: "conditional",
          url: "/plugin/u/member.css",
          process: (context) => context.user !== undefined,
        },
        {
          name: "editor",
          location: "client",
          type: "conditional",
          url: "/plugin/u/editor.css",
          process: (context) => context.user?.caps.has("edit") === true,
        },
      ],
    }),
    files,
  };
  nextpressRegistries.stylesheets.register(addon);
  nextpressRegistries.files.register(addon);
});

afterAll(() => {
  nextpressRegistries.stylesheets.unregisterAddon("plugin:u");
  nextpressRegistries.files.unregisterAddon("plugin:u");
  rmSync(dir, { recursive: true, force: true });
});

test("the action gives only the conditional stylesheets that are on for the simulated user", async () => {
  expect(await getCanvasStylesheetsOn({ page })).toEqual([]);
  expect(await getCanvasStylesheetsOn({ page, user: { userId: "u2", role: "subscriber", caps: [] } })).toEqual(["member"]);
  expect(await getCanvasStylesheetsOn({ page, user: { userId: "u3", role: "editor", caps: ["edit"] } })).toEqual([
    "member",
    "editor",
  ]);
});

test("the caller's own session gates the action", async () => {
  guard.allowed = false;
  try {
    await expect(getCanvasStylesheetsOn({ page })).rejects.toThrow("not authorised");
  } finally {
    guard.allowed = true;
  }
});
