import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { resolveManifestPaths } from "NextPress/addons/resolveManifestPaths";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "nextpress-paths-"));
  mkdirSync(path.join(dir, "components"));
  mkdirSync(path.join(dir, "styles"));
  for (const file of [
    "components/List.mjs",
    "components/List.server.mjs",
    "components/List.css",
    "components/listData.server.mjs",
    "api.server.mjs",
    "options.mjs",
    "welcome.html",
    "Header.mjs",
    "styles/site.css",
    "styles/parts.css",
    "styles/logo.svg",
    "styles/unused.png",
    "layout.json",
    "layout-styles.json",
    "head.server.mjs",
  ]) {
    writeFileSync(path.join(dir, file), "");
  }
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const abs = (file: string) => path.join(dir, file);

test("browser files become URLs, server files absolute paths", () => {
  const { manifest, files, problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageElements: [
      {
        name: "list",
        clientRenderFile: "components/List.mjs",
        serverRenderFile: "components/List.server.mjs",
        stylesheet: "components/List.css",
        loadData: "file:components/listData.server.mjs;function:load",
        settings: [{ key: "kind", type: "select", label: "Kind", options: "file:options.mjs;function:kinds" }],
      },
    ],
    serverActions: [{ id: "a1", handler: "file:api.server.mjs;function:act" }],
    mailTemplates: [
      {
        name: "welcome",
        label: "Welcome",
        description: "",
        mailFields: [],
        defaultSubject: "Hi",
        defaultContent: { html: "file:welcome.html", text: "Plain text" },
      },
    ],
  });

  expect(problems).toEqual([]);
  const [element] = manifest.pageElements!;
  expect(element.clientRenderFile).toBe("/plugin/blog/components/List.mjs?v=e3b0c44298");
  expect(element.stylesheet).toBe("/plugin/blog/components/List.css?v=e3b0c44298");
  expect(element.serverRenderFile).toBe(abs("components/List.server.mjs"));
  expect(element.loadData).toBe(`file:${abs("components/listData.server.mjs")};function:load`);
  expect(element.settings![0]).toMatchObject({ options: `file:${abs("options.mjs")};function:kinds` });
  expect(manifest.serverActions![0].handler).toBe(`file:${abs("api.server.mjs")};function:act`);
  expect(manifest.mailTemplates![0].defaultContent).toEqual({
    html: `file:${abs("welcome.html")}`,
    text: "Plain text",
  });
  expect(files).toEqual([
    {
      url: "/plugin/blog/components/List.mjs",
      diskPath: abs("components/List.mjs"),
      src: "/plugin/blog/components/List.mjs?v=e3b0c44298",
      stylesheet: "/plugin/blog/components/List.css?v=e3b0c44298",
    },
    { url: "/plugin/blog/components/List.css", diskPath: abs("components/List.css") },
  ]);
});

test("a bundle shared by two entries is listed once", () => {
  const { files } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    adminMenuPages: [
      { path: "a", menuLabel: "A", clientRenderFile: "components/List.mjs" },
      { path: "b", menuLabel: "B", clientRenderFile: "components/List.mjs", stylesheet: "components/List.css" },
    ],
  });

  expect(files.filter((file) => file.url === "/plugin/blog/components/List.mjs")).toEqual([
    {
      url: "/plugin/blog/components/List.mjs",
      diskPath: abs("components/List.mjs"),
      src: "/plugin/blog/components/List.mjs?v=e3b0c44298",
      stylesheet: "/plugin/blog/components/List.css?v=e3b0c44298",
    },
  ]);
});

test("a theme's URLs use /theme", () => {
  const { manifest } = resolveManifestPaths("theme", "dark", dir, {
    name: "dark",
    header: { clientRenderFile: "Header.mjs" },
  });
  expect(manifest.header?.clientRenderFile).toBe("/theme/dark/Header.mjs?v=e3b0c44298");
});

test("a change to a client bundle gives a new version in its URL", () => {
  writeFileSync(abs("components/Card.mjs"), "export default 1;");
  const declare = () =>
    resolveManifestPaths("plugin", "blog", dir, {
      name: "blog",
      pageElements: [{ name: "card", clientRenderFile: "components/Card.mjs" }],
    }).manifest.pageElements![0].clientRenderFile;

  const first = declare();
  writeFileSync(abs("components/Card.mjs"), "export default 2;");

  expect(first).toMatch(/^\/plugin\/blog\/components\/Card\.mjs\?v=[0-9a-f]{10}$/);
  expect(declare()).not.toBe(first);
});

test("a path outside the folder or to no file is a problem", () => {
  const { problems, files } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageElements: [{ name: "a", clientRenderFile: "../escape.mjs" }],
    clientComponents: [{ name: "b", serverRenderFile: "Missing.server.mjs" }],
  });

  expect(problems).toEqual([
    '"../escape.mjs" is not a file in the addon folder',
    '"Missing.server.mjs" is not a file in the addon folder',
  ]);
  expect(files).toEqual([]);
});

test("a page type's layout content becomes an absolute server path", () => {
  const { manifest, problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageTypes: [{ name: "post", layout: { content: "layout.json" } }],
  });

  expect(problems).toEqual([]);
  expect(manifest.pageTypes?.[0].layout?.content).toBe(abs("layout.json"));
});

test("a page type's layout styles become an absolute server path", () => {
  const { manifest, problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageTypes: [{ name: "post", layout: { styles: "layout-styles.json" } }],
  });

  expect(problems).toEqual([]);
  expect(manifest.pageTypes?.[0].layout?.styles).toBe(abs("layout-styles.json"));
});

test("a page type's page template paths become absolute server paths", () => {
  const { manifest, problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageTypes: [{ name: "post", pageTemplate: { content: "layout.json", styles: "layout-styles.json" } }],
  });

  expect(problems).toEqual([]);
  expect(manifest.pageTypes?.[0].pageTemplate).toEqual({
    content: abs("layout.json"),
    styles: abs("layout-styles.json"),
  });
});

test("a page template path outside the folder is a problem", () => {
  const { problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageTypes: [{ name: "post", pageTemplate: { content: "../layout.json" } }],
  });

  expect(problems).toEqual(['"../layout.json" is not a file in the addon folder']);
});

test("a layout content path outside the folder is a problem", () => {
  const { problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageTypes: [{ name: "post", layout: { content: "../layout.json" } }],
  });

  expect(problems).toEqual(['"../layout.json" is not a file in the addon folder']);
});

test("a theme's layout default paths become absolute server paths", () => {
  const { manifest, problems } = resolveManifestPaths("theme", "nine", dir, {
    name: "nine",
    layoutDefaults: [{ pageType: "post", content: "layout.json", styles: "layout-styles.json" }],
    archiveLayoutDefaults: [{ taxonomy: "category", content: "layout.json", styles: "layout-styles.json" }],
  });

  expect(problems).toEqual([]);
  expect(manifest.layoutDefaults).toEqual([
    { pageType: "post", content: abs("layout.json"), styles: abs("layout-styles.json") },
  ]);
  expect(manifest.archiveLayoutDefaults).toEqual([
    { taxonomy: "category", content: abs("layout.json"), styles: abs("layout-styles.json") },
  ]);
});

test("a theme layout default path outside the folder is a problem", () => {
  const { problems } = resolveManifestPaths("theme", "nine", dir, {
    name: "nine",
    layoutDefaults: [{ pageType: "post", content: "../layout.json" }],
    archiveLayoutDefaults: [{ taxonomy: "category", content: "../layout.json" }],
  });

  expect(problems).toEqual([
    '"../layout.json" is not a file in the addon folder',
    '"../layout.json" is not a file in the addon folder',
  ]);
});

test("absent keys stay absent", () => {
  const { manifest } = resolveManifestPaths("plugin", "blog", dir, { name: "blog" });
  expect(manifest).toEqual({ name: "blog" });
});

test("the files registry serves an addon's files until it unregisters", () => {
  const files = nextpressRegistries.files;
  const bundle = { url: "/plugin/blog/a.mjs", diskPath: abs("a.mjs"), stylesheet: "/plugin/blog/a.css" };
  files.register({ ...testAddon("blog"), files: [bundle] });

  expect(files.diskPath("/plugin/blog/a.mjs")).toBe(abs("a.mjs"));
  expect(files.diskPath("/plugin/blog/a.mjs?v=e3b0c44298")).toBe(abs("a.mjs"));
  expect(files.diskPath("/theme/blog/a.mjs")).toBeUndefined();
  expect(files.atDiskPath(abs("a.mjs"))).toEqual(bundle);

  files.unregisterAddon("plugin:blog");
  expect(files.diskPath("/plugin/blog/a.mjs")).toBeUndefined();
  expect(files.atDiskPath(abs("a.mjs"))).toBeUndefined();
});

test("a path stylesheet and its referenced files become URLs on the allow-list", () => {
  const { manifest, files, problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    stylesheets: [
      {
        name: "site",
        location: "client",
        type: "static",
        url: "styles/site.css",
        files: ["styles/parts.css", "styles/logo.svg"],
      },
      { name: "font", location: "client", type: "static", url: "https://fonts.example/a.css" },
      { name: "cdn", location: "client", type: "static", url: "//cdn.example/b.css" },
      { name: "pick", location: "cpanel", type: "conditional", url: "styles/parts.css", process: "file:head.server.mjs;function:pick" },
    ],
    metaTags: [
      { location: "client", type: "dynamic", metaType: "property", metaKey: "og:title", process: "file:head.server.mjs;function:title" },
    ],
  });

  expect(problems).toEqual([]);
  const [site, font, cdn, pick] = manifest.stylesheets!;
  expect(site.url).toBe("/plugin/blog/styles/site.css");
  expect(site.files).toEqual(["/plugin/blog/styles/parts.css", "/plugin/blog/styles/logo.svg"]);
  expect(font.url).toBe("https://fonts.example/a.css");
  expect(cdn.url).toBe("//cdn.example/b.css");
  expect(pick.url).toBe("/plugin/blog/styles/parts.css");
  expect(pick.process).toBe(`file:${abs("head.server.mjs")};function:pick`);
  expect(manifest.metaTags![0].process).toBe(`file:${abs("head.server.mjs")};function:title`);
  // The unreferenced image stays off the list.
  expect(files).toEqual([
    { url: "/plugin/blog/styles/site.css", diskPath: abs("styles/site.css") },
    { url: "/plugin/blog/styles/parts.css", diskPath: abs("styles/parts.css") },
    { url: "/plugin/blog/styles/logo.svg", diskPath: abs("styles/logo.svg") },
  ]);
});

test("a stylesheet path outside the addon folder is a problem", () => {
  const { problems, files } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    stylesheets: [
      { name: "a", location: "client", type: "static", url: "../escape.css", files: ["../logo.svg"] },
    ],
  });

  expect(problems).toEqual([
    '"../escape.css" is not a file in the addon folder',
    '"../logo.svg" is not a file in the addon folder',
  ]);
  expect(files).toEqual([]);
});

test("an element stylesheet URL carries the hash of its compiled CSS", () => {
  writeFileSync(abs("components/Card.css"), "a{color:red}");
  const { manifest, files } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageElements: [{ name: "card", clientRenderFile: "components/List.mjs", stylesheet: "components/Card.css" }],
  });

  expect(manifest.pageElements![0].stylesheet).toBe("/plugin/blog/components/Card.css?v=ea159630e7");
  expect(manifest.pageElements![0].stylesheetHash).toBe("ea159630e7");
  expect(files.find((file) => file.url === "/plugin/blog/components/List.mjs")?.stylesheet).toBe(
    "/plugin/blog/components/Card.css?v=ea159630e7"
  );
});

test("a change to the compiled CSS gives a new stylesheet hash", () => {
  writeFileSync(abs("components/Card.css"), "a{color:blue}");
  const { manifest } = resolveManifestPaths("theme", "dark", dir, {
    name: "dark",
    header: { clientRenderFile: "Header.mjs", stylesheet: "components/Card.css" },
  });

  expect(manifest.header?.stylesheet).toBe("/theme/dark/components/Card.css?v=a47fbb0034");
});

test("a required stylesheet URL carries the hash of the file and of its referenced files", () => {
  writeFileSync(abs("styles/shared.css"), '@import "parts.css";');
  writeFileSync(abs("styles/parts.css"), ".p{color:red}");
  const declare = () =>
    resolveManifestPaths("plugin", "blog", dir, {
      name: "blog",
      pageElements: [
        {
          name: "card",
          requiredStylesheets: [
            { url: "styles/shared.css", files: ["styles/parts.css", "styles/logo.svg"] },
            { url: "https://fonts.example/a.css" },
          ],
        },
      ],
    });

  const { manifest, files } = declare();
  const [shared, font] = manifest.pageElements![0].requiredStylesheets!;
  expect(shared).toEqual({ url: "/plugin/blog/styles/shared.css?v=c892876f5e", hash: "c892876f5e" });
  expect(font).toEqual({ url: "https://fonts.example/a.css" });
  expect(files.map((file) => file.url)).toEqual([
    "/plugin/blog/styles/shared.css",
    "/plugin/blog/styles/parts.css",
    "/plugin/blog/styles/logo.svg",
  ]);

  writeFileSync(abs("styles/parts.css"), ".p{color:blue}");
  expect(declare().manifest.pageElements![0].requiredStylesheets![0].hash).not.toBe("c892876f5e");
});

test("a required stylesheet path outside the addon folder is a problem", () => {
  const { problems } = resolveManifestPaths("plugin", "blog", dir, {
    name: "blog",
    pageElements: [{ name: "card", requiredStylesheets: [{ url: "../escape.css" }] }],
  });

  expect(problems).toEqual(['"../escape.css" is not a file in the addon folder']);
});
