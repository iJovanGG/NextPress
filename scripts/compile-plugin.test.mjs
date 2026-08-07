import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, symlinkSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

// Run with `npm run test:compile`. Compiles fixture addons in a temp folder with
// the real compiler and checks the CSS it emits.
const ROOT = path.join(tmpdir(), "nextpress-compile-cases");

let pass = 0, fail = 0;

function ok(label, condition, detail) {
  if (condition) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label}${detail ? ` -- ${detail}` : ""}`); }
}

// The compiler requires a type and a version. A fixture manifest gets plugin and
// 0.1.0 unless it sets its own; a test of the check uses rawAddon.
function addon(name, files) {
  const manifest = files["manifest.json"];
  const withIdentity =
    manifest && typeof manifest === "object"
      ? { "manifest.json": { type: "plugin", version: "0.1.0", ...manifest } }
      : {};
  return rawAddon(name, { ...files, ...withIdentity });
}

function rawAddon(name, files) {
  const dir = path.join(ROOT, name);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, "src", rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

function compile(dir) {
  return spawnSync(process.execPath, ["scripts/compile-plugin.mjs", dir], { encoding: "utf8" });
}

const read = (dir, file) => readFileSync(path.join(dir, file), "utf8");

// The value the class map holds for one class, in a minified or a readable bundle.
function mapped(bundle, className) {
  return new RegExp(`"?${className}"?:\\s*"([^"]+)"`).exec(bundle)?.[1];
}

const MODULE_CSS = `.box { color: red; }
.base { padding: 4px; }
.button { composes: base; border: 1px solid; }
:global(.np-global) { color: blue; }
`;

const MODULE_BOX = `import s from "./ModuleBox.module.css";
export default function ModuleBox() {
  return <div className={s.box}><span className={s.button} /></div>;
}
`;

// The stub of a host package exports every name of the installed package, so an addon can import any of them.
const hostNames = addon("hostnames", {
  "manifest.json": { name: "hostnames", pageElements: [{ name: "hostbox", renderFile: "HostBox.tsx" }] },
  "HostBox.tsx": `import { Children, useDebugValue, useImperativeHandle } from "react";
export default function HostBox({ children }: { children?: unknown }) {
  useDebugValue("x");
  useImperativeHandle(undefined, () => ({}));
  return <>{Children.count(children)}</>;
}
`,
});
const hostNamesResult = compile(hostNames);
ok("an addon imports names that no list holds", hostNamesResult.status === 0, hostNamesResult.stderr);
if (hostNamesResult.status === 0) {
  const hostServer = read(hostNames, "HostBox.server.mjs");
  ok("a fragment is the shared symbol of the host", hostServer.includes('Symbol.for("react.fragment")'));
  ok("a hook forwards to the host", hostServer.includes("__resolve().useDebugValue.apply"));
}

rmSync(ROOT, { recursive: true, force: true });

console.log("module import, plain import, no CSS");
const a = addon("cssa", {
  "manifest.json": {
    name: "cssa",
    pageElements: [
      { name: "modulebox", renderFile: "ModuleBox.tsx" },
      { name: "plainbox", renderFile: "PlainBox.tsx" },
      { name: "nocss", renderFile: "NoCss.tsx" },
    ],
    adminMenuPages: [
      { path: "srv", menuLabel: "Srv", filePath: "ServerPage.tsx", serverOnly: true },
    ],
  },
  "ServerPage.module.css": ".panel { color: teal; }\n",
  "ServerPage.tsx": `import s from "./ServerPage.module.css";
import Link from "next/link";
import Badge from "./Badge";
export default async function ServerPage() {
  return <div className={s.panel}><Badge /><Link href="/x">x</Link></div>;
}
`,
  "ModuleBox.module.css": MODULE_CSS,
  "ModuleBox.tsx": `import s from "./ModuleBox.module.css";
import Badge from "./Badge";
export default function ModuleBox() {
  return <div className={s.box}><span className={s.button} /><Badge /></div>;
}
`,
  "Badge.tsx": `"use client";
import b from "./Badge.module.css";
export default function Badge() { return <span className={b.badge} />; }
`,
  "Badge.module.css": ".badge { color: green; }\n",
  "PlainBox.tsx": `import "./PlainBox.css";
export default function PlainBox() { return <div className="plain-box" />; }
`,
  "PlainBox.css": ".plain-box { color: purple; }\n",
  "NoCss.tsx": "export default function NoCss() { return <div />; }\n",
});

const resultA = compile(a);
ok("compiles", resultA.status === 0, resultA.stderr);

if (resultA.status === 0) {
  const manifest = JSON.parse(read(a, "manifest.json"));
  const element = (name) => manifest.pageElements.find((entry) => entry.name === name);

  ok("module import: manifest has stylesheet", element("modulebox").stylesheet === "ModuleBox.css",
    JSON.stringify(element("modulebox")));
  const moduleCss = read(a, "ModuleBox.css");
  const server = read(a, "ModuleBox.server.mjs");
  const client = read(a, "ModuleBox.mjs");

  const box = mapped(server, "box");
  ok("module import: class is hashed", /^[\w-]+_box$/.test(box ?? ""), box);
  ok("module import: CSS has the hashed class", moduleCss.includes(`.${box}{`), moduleCss);
  ok("module import: CSS has no unhashed class", !/\.box\{/.test(moduleCss), moduleCss);
  ok("client and server builds agree", mapped(client, "box") === box,
    `${mapped(client, "box")} vs ${box}`);

  const button = mapped(server, "button")?.split(" ") ?? [];
  ok("composes adds the composed class", button.length === 2 && button.includes(mapped(server, "base")),
    button.join(" "));
  ok(":global keeps its name", moduleCss.includes(".np-global{"), moduleCss);

  const badge = (manifest.clientComponents ?? []).find((entry) => entry.name === "badge");
  ok("\"use client\" child has its own stylesheet", badge?.stylesheet === "Badge.css", JSON.stringify(badge));
  ok("server-only entry: child is a ClientSlot stub", read(a, "ServerPage.server.mjs").includes("ClientSlot"));
  ok("server-only entry: the stub names the child's bundle by its own URL",
    read(a, "ServerPage.server.mjs").includes('new URL("./Badge.mjs", import.meta.url)'));
  ok("server-only entry: next/link renders the host's client reference",
    read(a, "ServerPage.server.mjs").includes("__NEXTPRESS_HOST_CLIENT_REFS__") && !read(a, "ServerPage.server.mjs").includes("__NEXT_LINK__"));
  ok("client bundle registers under its script URL", client.includes("document.currentScript.src"));
  // esbuild's "// <source path>" comments name the folder, not the addon.
  const code = (file) => read(a, file).replace(/^\s*\/\/.*$/gm, "");
  const named = ["ModuleBox.mjs", "ModuleBox.server.mjs", "ServerPage.server.mjs", "Badge.mjs"]
    .filter((file) => code(file).includes("cssa"));
  ok("no bundle carries the addon name", named.length === 0,
    named.map((file) => `${file}: ${code(file).match(/.{0,60}cssa.{0,40}/)?.[0]}`).join(" | "));
  ok("client entry: server build bundles the child", !server.includes("ClientSlot"));
  ok("child CSS is in the child's file", read(a, "Badge.css").includes("_badge{"));
  ok("client entry: child CSS is also in the parent's file", moduleCss.includes("_badge{"), moduleCss);

  const serverPage = manifest.adminMenuPages.find((entry) => entry.path === "srv");
  ok("server-only entry: manifest has stylesheet", serverPage?.stylesheet === "ServerPage.css",
    JSON.stringify(serverPage));
  const serverCss = read(a, "ServerPage.css");
  ok("server-only entry: CSS has its own class", serverCss.includes("_panel{"), serverCss);
  ok("server-only entry: child CSS is not in the parent's file", !serverCss.includes("_badge"), serverCss);

  ok("plain import: manifest has stylesheet", element("plainbox").stylesheet === "PlainBox.css");
  ok("plain import: CSS keeps the class name", read(a, "PlainBox.css") === ".plain-box{color:purple}",
    read(a, "PlainBox.css"));

  ok("no CSS: no stylesheet key", !("stylesheet" in element("nocss")));
  ok("no CSS: no file", !existsSync(path.join(a, "NoCss.css")));
  ok("CSS source is not copied", !existsSync(path.join(a, "ModuleBox.module.css")));
}

console.log("two addons, same file");
const b = addon("cssb", {
  "manifest.json": { name: "cssb", pageElements: [{ name: "modulebox", renderFile: "ModuleBox.tsx" }] },
  "ModuleBox.module.css": MODULE_CSS,
  "ModuleBox.tsx": MODULE_BOX,
});
const resultB = compile(b);
ok("compiles", resultB.status === 0, resultB.stderr);
if (resultA.status === 0 && resultB.status === 0) {
  const boxA = mapped(read(a, "ModuleBox.server.mjs"), "box");
  const boxB = mapped(read(b, "ModuleBox.server.mjs"), "box");
  ok("class names differ", boxA !== boxB, `${boxA} vs ${boxB}`);
}

console.log("composes from another file");
const c = addon("cssc", {
  "manifest.json": { name: "cssc", pageElements: [{ name: "modulebox", renderFile: "ModuleBox.tsx" }] },
  "ModuleBox.module.css": `.button { composes: base from "./other.module.css"; }\n`,
  "other.module.css": ".base { padding: 4px; }\n",
  "ModuleBox.tsx": MODULE_BOX,
});
const resultC = compile(c);
ok("fails", resultC.status !== 0);
ok("names the problem", resultC.stderr.includes("is not supported"), resultC.stderr.slice(0, 300));

console.log("theme header, footer, screenshot");
const t = addon("themea", {
  "manifest.json": {
    name: "themea",
    header: {
      renderFile: "Header.tsx",
      loadData: "file:headerData.ts;function:loadHeader",
    },
    footer: { renderFile: "parts/Footer.tsx" },
    screenshot: "screenshot.png",
  },
  "Header.tsx": `import s from "./Header.module.css";
import Toggle from "./Toggle";
export default function Header() { return <header className={s.bar}><Toggle /></header>; }
`,
  "Header.module.css": ".bar { display: flex; }\n",
  "Toggle.tsx": `"use client";
export default function Toggle() { return <button />; }
`,
  "headerData.ts": "export async function loadHeader() { return { ok: true }; }\n",
  "parts/Footer.tsx": "export default function Footer() { return <footer />; }\n",
  "screenshot.png": "not really a png",
});
const resultT = compile(t);
ok("compiles", resultT.status === 0, resultT.stderr);

if (resultT.status === 0) {
  const manifest = JSON.parse(read(t, "manifest.json"));
  ok("header: compiled paths", manifest.header?.clientRenderFile === "Header.mjs" &&
    manifest.header?.serverRenderFile === "Header.server.mjs" && !("renderFile" in manifest.header),
    JSON.stringify(manifest.header));
  ok("header: stylesheet", manifest.header?.stylesheet === "Header.css", JSON.stringify(manifest.header));
  ok("header: loadData points at the build",
    manifest.header?.loadData === "file:headerData.server.mjs;function:loadHeader", manifest.header?.loadData);
  ok("header: loadData is built", existsSync(path.join(t, "headerData.server.mjs")));
  ok("header: bundle registers under its script URL",
    existsSync(path.join(t, "Header.mjs")) && read(t, "Header.mjs").includes("document.currentScript.src"));
  ok("header: server build bundles its \"use client\" child", !read(t, "Header.server.mjs").includes("ClientSlot"));
  ok("header: the child gets no bundle of its own", !("clientComponents" in manifest),
    JSON.stringify(manifest.clientComponents));
  ok("footer: compiled in its folder", manifest.footer?.clientRenderFile === "parts/Footer.mjs",
    JSON.stringify(manifest.footer));
  ok("screenshot: copied", existsSync(path.join(t, "screenshot.png")));
  ok("screenshot: path kept", manifest.screenshot === "screenshot.png");
}

console.log("theme screenshot of a wrong type");
const u = addon("themeb", {
  "manifest.json": { name: "themeb", screenshot: "screenshot.gif" },
  "screenshot.gif": "gif",
});
const resultU = compile(u);
ok("fails", resultU.status !== 0);
ok("names the problem", resultU.stderr.includes("screenshot"), resultU.stderr.slice(0, 300));

console.log("theme part name taken by a page element");
const v = addon("themec", {
  "manifest.json": {
    name: "themec",
    header: { renderFile: "Header.tsx" },
    pageElements: [{ name: "header", renderFile: "Header.tsx" }],
  },
  "Header.tsx": "export default function Header() { return <header />; }\n",
});
const resultV = compile(v);
ok("fails", resultV.status !== 0);
ok("names the problem", resultV.stderr.includes('"header"'), resultV.stderr.slice(0, 300));

console.log("setting sections");
const NOOP = "export default function Noop() { return <div />; }\n";
const s = addon("sectionsa", {
  "manifest.json": {
    name: "sectionsa",
    pageElements: [
      {
        name: "hero",
        renderFile: "Noop.tsx",
        sections: { content: "Content", "1": "Number", blank: "", unused: "Unused", layout: "Layout" },
        settings: [
          { key: "title", type: "text", section: "content" },
          { key: "lead", type: "text" },
          { key: "typo", type: "text", section: "contnet" },
          { key: "count", type: "number", section: "1" },
          { key: "note", type: "text", section: "blank" },
          { key: "gap", type: "text", section: "layout" },
        ],
      },
      {
        name: "card",
        renderFile: "Noop.tsx",
        sections: { unused: "Unused" },
        settings: [{ key: "title", type: "text" }],
      },
      { name: "list", renderFile: "Noop.tsx", sections: ["content"], settings: [] },
      {
        name: "styled",
        renderFile: "Noop.tsx",
        sections: { look: "Look", spare: "Spare" },
        settings: [{ key: "title", type: "text" }],
        styleSettings: [
          { key: "tone", type: "color", cssVariable: "--s-tone", section: "look" },
          { key: "odd", type: "color", cssVariable: "--s-odd", section: "missing" },
        ],
      },
    ],
  },
  "Noop.tsx": NOOP,
});
const resultS = compile(s);
ok("compiles", resultS.status === 0, resultS.stderr);

if (resultS.status === 0) {
  const manifest = JSON.parse(read(s, "manifest.json"));
  const element = (name) => manifest.pageElements.find((entry) => entry.name === name);
  const hero = element("hero");
  const sectionOf = (entry, key) => entry.settings.find((setting) => setting.key === key);
  const warned = (text) => resultS.stderr.includes(text);

  ok("used sections are kept, in map order", JSON.stringify(hero.sections) ===
    JSON.stringify({ content: "Content", layout: "Layout" }), JSON.stringify(hero.sections));
  ok("all settings are kept", hero.settings.map((setting) => setting.key).join() ===
    "title,lead,typo,count,note,gap", JSON.stringify(hero.settings));
  ok("a known section stays on its setting", sectionOf(hero, "title").section === "content");
  ok("an unknown section is removed from its setting", !("section" in sectionOf(hero, "typo")));
  ok("an invalid key: the section is removed from its setting", !("section" in sectionOf(hero, "count")));
  ok("an empty label: the section is removed from its setting", !("section" in sectionOf(hero, "note")));
  ok("a map that becomes empty is removed", !("sections" in element("card")), JSON.stringify(element("card")));
  ok("a map that is not an object is removed", !("sections" in element("list")), JSON.stringify(element("list")));

  ok("warns: unknown section", warned('sectionsa: element "hero": section "contnet" is not defined -- section removed from "typo"'),
    resultS.stderr);
  ok("warns: invalid key", warned('element "hero": section key "1" is not a valid name -- section removed'));
  ok("warns: invalid label", warned('element "hero": section "blank" has no label -- section removed'));
  ok("warns: setting of an invalid section", warned('element "hero": section "1" is not valid -- section removed from "count"') &&
    !warned('section "1" is not defined'), resultS.stderr);
  ok("warns: unused section", warned('element "hero": section "unused" is not used by any setting -- section removed'));
  ok("warns: not an object", warned('element "list": "sections" is not an object -- removed'));

  const styled = element("styled");
  ok("a section that only a style field uses is kept", JSON.stringify(styled.sections) === JSON.stringify({ look: "Look" }),
    JSON.stringify(styled.sections));
  ok("style fields are kept, with a known section", styled.styleSettings.map((setting) => setting.key).join() === "tone,odd" &&
    styled.styleSettings[0].section === "look", JSON.stringify(styled.styleSettings));
  ok("an unknown section is removed from a style field", !("section" in styled.styleSettings[1]));
  ok("warns: unknown section of a style field", warned('element "styled": section "missing" is not defined -- section removed from "odd"'),
    resultS.stderr);
  ok("warns: unused section with style fields", warned('element "styled": section "spare" is not used by any setting -- section removed'));
}

console.log("\naddon stylesheets");
const SITE_CSS = `@import "./parts/a.css";
@import url("https://fonts.example/x.css");
.a { background: url(logo.svg?v=1); }
.b { background: url(data:image/png;base64,AA); }
.c { background: url(/abs.png); }
.d { background: url(#frag); }
.e { background: url(//cdn.example/x.png); }
.f { background: url(http://cdn.example/y.png); }
@font-face { font-family: F; src: url(fonts/f.woff2?#iefix) format("woff2"); }
`;
const PARTS_A = `@import "../site.css";
@import "b.css";
.x { background: url(../logo.svg); }
`;
const PARTS_B = ".y { background: url(../../img/bg.png); }\n";
const sheets = addon("sheets", {
  "manifest.json": {
    name: "sheets",
    stylesheets: [
      { name: "font", location: "client", type: "static", url: "https://fonts.example/a.css" },
      { name: "cond", location: "client", type: "conditional", url: "styles/cond.css", process: "file:pick.mjs;function:pick" },
    ],
  },
  "styles/manifest.json": {
    stylesheets: [
      { name: "site", location: "client", type: "static", url: "site.css", files: ["../secret.txt"] },
      { name: "lone", location: "cpanel", type: "static", url: "lone.css" },
    ],
  },
  "styles/site.css": SITE_CSS,
  "styles/parts/a.css": PARTS_A,
  "styles/parts/b.css": PARTS_B,
  "styles/lone.css": ".lone { color: red; }\n",
  "styles/cond.css": ".cond { background: url(logo.svg); }\n",
  "styles/logo.svg": "<svg/>",
  "styles/fonts/f.woff2": "font",
  "img/bg.png": "png",
  "img/unused.png": "png",
  "pick.mjs": "export const pick = () => true;\n",
});
{
  const result = compile(sheets);
  ok("stylesheets: compiles", result.status === 0, result.stderr);
  const manifest = JSON.parse(read(sheets, "manifest.json"));
  const byName = (name) => manifest.stylesheets.find((entry) => entry.name === name);

  ok("stylesheets: path url is root-relative", byName("site").url === "styles/site.css", byName("site").url);
  ok("stylesheets: files lists each referenced file once",
    JSON.stringify([...byName("site").files].sort()) ===
      JSON.stringify(["img/bg.png", "styles/fonts/f.woff2", "styles/logo.svg", "styles/parts/a.css", "styles/parts/b.css"]),
    JSON.stringify(byName("site").files));
  ok("stylesheets: no references, no files", !("files" in byName("lone")), JSON.stringify(byName("lone")));
  ok("stylesheets: outside url has no files", !("files" in byName("font")), JSON.stringify(byName("font")));
  ok("stylesheets: conditional entry keeps its process", byName("cond").process === "file:pick.mjs;function:pick", JSON.stringify(byName("cond")));
  ok("stylesheets: conditional path entry lists its files",
    JSON.stringify(byName("cond").files) === JSON.stringify(["styles/logo.svg"]), JSON.stringify(byName("cond")));
  ok("stylesheets: conditional file copied", read(sheets, "styles/cond.css") === ".cond { background: url(logo.svg); }\n");
  ok("stylesheets: declared file copied as it is", read(sheets, "styles/site.css") === SITE_CSS);
  ok("stylesheets: imported files copied as they are",
    read(sheets, "styles/parts/a.css") === PARTS_A && read(sheets, "styles/parts/b.css") === PARTS_B);
  ok("stylesheets: referenced assets copied", existsSync(path.join(sheets, "styles/logo.svg")) &&
    existsSync(path.join(sheets, "img/bg.png")));
}

const brokenSheet = (name, files, url = "site.css") =>
  addon(name, {
    "manifest.json": { name, stylesheets: [{ name: "site", location: "client", type: "static", url }] },
    ...files,
  });
const fails = (label, dir, fragment) => {
  const result = compile(dir);
  ok(label, result.status !== 0 && result.stderr.includes(fragment), result.stderr || "compiled");
};

console.log("\naddon colors");

const withColors = (name, colors) => addon(name, { "manifest.json": { name, colors } });

{
  const dir = withColors("colorsok", [{ name: "brand", label: "Brand" }]);
  const result = compile(dir);
  ok("colors: a valid key compiles", result.status === 0, result.stderr);
  ok("colors: the compiled manifest keeps them",
    JSON.parse(read(dir, "manifest.json")).colors?.[0]?.name === "brand");
}

fails("colors: a bad name fails", withColors("colorbadname", [{ name: "Brand", label: "Brand" }]), 'color "Brand": name must match');
fails("colors: an empty label fails", withColors("colornolabel", [{ name: "brand", label: " " }]), 'color "brand": label must be a non-empty string');
fails("colors: a default fails", withColors("colordefault", [{ name: "brand", label: "Brand", default: "#fff" }]), 'color "brand": default is not a color key');
fails("colors: a repeated name fails", withColors("colorrepeat", [{ name: "brand", label: "A" }, { name: "brand", label: "B" }]), 'duplicate name "brand"');
fails("colors: a value that is not an array fails", withColors("colornotarray", "brand"), '"colors" must be an array');

fails("stylesheets: a missing declared path fails",
  brokenSheet("sheetmissing", {}), 'stylesheet "site": "site.css" is not a file in src/');
fails("stylesheets: a declared path that is not .css fails",
  brokenSheet("sheetnotcss", { "site.scss": "" }, "site.scss"), 'stylesheet "site": "site.scss" is not a .css file');
fails("stylesheets: a missing reference fails",
  brokenSheet("sheetgone", { "site.css": '@import "gone.css";' }), 'stylesheet "site": site.css references "gone.css", which does not exist');
{
  const dir = brokenSheet("sheetescape", { "site.css": ".a { background: url(../outside.png); }" });
  writeFileSync(path.join(dir, "outside.png"), "png");
  fails("stylesheets: a reference outside src/ fails", dir,
    'stylesheet "site": site.css references "../outside.png", which is outside src/');
}
fails("stylesheets: a reference to code fails",
  brokenSheet("sheetcode", { "site.css": ".a { background: url(tool.mjs); }", "tool.mjs": "" }),
  'stylesheet "site": site.css references "tool.mjs", which is code or a manifest');
fails("stylesheets: a reference to a manifest fails",
  brokenSheet("sheetmanifest", { "site.css": '@import "sub/manifest.json";', "sub/manifest.json": "{}" }),
  'stylesheet "site": site.css references "sub/manifest.json", which is code or a manifest');

{
  const dir = brokenSheet("sheetdecode", {
    "site.css": '.a { background: url("fonts/My%20Font.woff2"); } .b { background: url(about:blank); }',
    "fonts/My Font.woff2": "font",
  });
  const result = compile(dir);
  const files = result.status === 0 ? JSON.parse(read(dir, "manifest.json")).stylesheets[0].files : [];
  ok("stylesheets: a percent-encoded reference is decoded and other schemes are ignored",
    JSON.stringify(files) === JSON.stringify(["fonts/My Font.woff2"]), result.stderr || JSON.stringify(files));
}
fails("stylesheets: a copy onto an element's compiled stylesheet fails",
  addon("sheetclash", {
    "manifest.json": {
      name: "sheetclash",
      pageElements: [{ name: "box", renderFile: "Box.tsx" }],
      stylesheets: [{ name: "site", location: "client", type: "static", url: "Box.css" }],
    },
    "Box.tsx": 'import "./Box.css";\nexport default function Box() { return <div className="box" />; }\n',
    "Box.css": ".box { color: red; }\n",
  }),
  '"Box.css" is a copied stylesheet and also the compiled stylesheet of an element');

console.log("\nelement required stylesheets");
const SHARED_CSS = `@import "./parts/base.css";
.shared { background: url(../img/dot.png); }
`;
const SHARED_BASE = ".base { color: red; }\n";
const required = addon("required", {
  "manifest.json": { name: "required" },
  "components/manifest.json": {
    pageElements: [
      {
        name: "card",
        renderFile: "Card.tsx",
        requiredStylesheets: ["shared.css", "lone.css", "https://fonts.example/a.css"],
      },
    ],
  },
  "components/Card.tsx": 'export default function Card() { return <div className="card" />; }\n',
  "components/shared.css": SHARED_CSS,
  "components/parts/base.css": SHARED_BASE,
  "components/lone.css": ".lone { color: blue; }\n",
  "img/dot.png": "png",
});
{
  const result = compile(required);
  ok("required: compiles", result.status === 0, result.stderr);
  const card = JSON.parse(read(required, "manifest.json")).pageElements[0];
  ok("required: each entry is { url, files? } with a root-relative path",
    JSON.stringify(card.requiredStylesheets) === JSON.stringify([
      { url: "components/shared.css", files: ["components/parts/base.css", "img/dot.png"] },
      { url: "components/lone.css" },
      { url: "https://fonts.example/a.css" },
    ]),
    JSON.stringify(card.requiredStylesheets));
  ok("required: file copied as it is", read(required, "components/shared.css") === SHARED_CSS);
  ok("required: imported file copied as it is", read(required, "components/parts/base.css") === SHARED_BASE);
  ok("required: referenced asset copied", existsSync(path.join(required, "img/dot.png")));
}

const brokenRequired = (name, files, requiredStylesheets) =>
  addon(name, {
    "manifest.json": {
      name,
      pageElements: [{ name: "box", renderFile: "Box.tsx", requiredStylesheets }],
    },
    "Box.tsx": 'import "./Box.css";\nexport default function Box() { return <div className="box" />; }\n',
    "Box.css": ".box { color: red; }\n",
    ...files,
  });
fails("required: a missing path fails",
  brokenRequired("requiredmissing", {}, ["gone.css"]), '"gone.css" is not a file in src/');
{
  const dir = brokenRequired("requiredescape", {}, ["../outside.css"]);
  writeFileSync(path.join(dir, "outside.css"), ".x {}");
  fails("required: a path outside src/ fails", dir, '"../outside.css" is not a file in src/');
}
fails("required: a copy onto an element's compiled stylesheet fails",
  brokenRequired("requiredclash", {}, ["Box.css"]),
  '"Box.css" is a copied stylesheet and also the compiled stylesheet of an element');

console.log("\nserver actions");
const ACTIONS = `"use server";
export async function greet(name) { return "ACTION_BODY " + name; }
export const when = async () => new Date(0);
`;
const actionFiles = {
  "manifest.json": {
    name: "acta",
    pageElements: [{ name: "greeter", renderFile: "Greeter.tsx" }],
    adminMenuPages: [{ path: "srv", menuLabel: "Srv", filePath: "ServerGreeter.tsx", serverOnly: true }],
  },
  "actions.ts": ACTIONS,
  "more/other.ts": `"use server";\nexport async function greet() { return 1; }\n`,
  "Greeter.tsx": `import { greet } from "./actions";
export default function Greeter() { return <button onClick={() => greet("x")} />; }
`,
  "ServerGreeter.tsx": `import { greet } from "./actions";
export default async function ServerGreeter() { return <div>{await greet("y")}</div>; }
`,
};
const navigationActions = addon("actnav", {
  "manifest.json": { name: "actnav", pageElements: [] },
  "guards.ts": `"use server";
import { forbidden, notFound, redirect, RedirectType, unauthorized } from "next/navigation";
export async function deny() { forbidden(); }
export async function signIn() { unauthorized(); }
export async function missing() { notFound(); }
export async function away() { redirect("/x", RedirectType.replace); }
`,
});
const resultNavigation = compile(navigationActions);
ok("server actions: an action may import every navigation error from next/navigation",
  resultNavigation.status === 0, resultNavigation.stderr);

const act = addon("acta", actionFiles);
const resultAct = compile(act);
ok("server actions: compiles", resultAct.status === 0, resultAct.stderr);

if (resultAct.status === 0) {
  const manifest = JSON.parse(read(act, "manifest.json"));
  const actions = manifest.serverActions ?? [];
  const handlerOf = (handler) => actions.find((entry) => entry.handler === handler);
  const greet = handlerOf("file:actions.server.mjs;function:greet");
  const when = handlerOf("file:actions.server.mjs;function:when");
  const otherGreet = handlerOf("file:more/other.server.mjs;function:greet");

  ok("server actions: one entry per export", actions.length === 3 && greet && when && otherGreet,
    JSON.stringify(actions));
  ok("server actions: each file compiles to a server module",
    existsSync(path.join(act, "actions.server.mjs")) && read(act, "actions.server.mjs").includes("ACTION_BODY") &&
      existsSync(path.join(act, "more/other.server.mjs")));

  const ids = actions.map((entry) => entry.id);
  ok("server actions: a different file or export gives a different ID", new Set(ids).size === 3, ids.join());

  const again = compile(act);
  let idsAgain = [];
  if (again.status === 0) {
    const manifestAgain = JSON.parse(read(act, "manifest.json"));
    idsAgain = manifestAgain.serverActions.map((entry) => entry.id);
  }
  ok("server actions: two compiles give the same IDs", JSON.stringify(idsAgain) === JSON.stringify(ids),
    again.stderr || `${idsAgain.join()} vs ${ids.join()}`);

  const client = read(act, "Greeter.mjs");
  ok("server actions: the client bundle holds the ID", client.includes(greet?.id));
  ok("server actions: the client bundle holds no action source", !client.includes("ACTION_BODY"));
  const ssr = read(act, "Greeter.server.mjs");
  ok("server actions: the SSR flavour holds the stub", ssr.includes(greet?.id) && !ssr.includes("ACTION_BODY"));
  const serverOnly = read(act, "ServerGreeter.server.mjs");
  ok("server actions: a serverOnly build calls the action in the server by its ID",
    serverOnly.includes("callServerActionOnServer") && serverOnly.includes(greet?.id) && !serverOnly.includes("ACTION_BODY"));
}

console.log("server action that imports a client component");
const stubbed = addon("clientstub", {
  "manifest.json": { name: "clientstub", pageElements: [{ name: "stubbox", renderFile: "StubBox.tsx" }] },
  "Widget.tsx": `"use client";
export function Extra() { return <i>EXTRA_MARKER</i>; }
export default function Widget() { return <b>WIDGET_MARKER</b>; }
`,
  "StubBox.tsx": `"use client";
import Widget, { Extra } from "./Widget";
export default function StubBox() { return <div><Widget /><Extra /></div>; }
`,
  "fields.ts": `import Widget, { Extra } from "./Widget";
import Outside from "../outside/Outside";
export const FIELDS = [{ component: Widget, extra: Extra, outside: Outside }];
`,
  "../outside/Outside.tsx": `"use client";
export default function Outside() { return <u>OUTSIDE_MARKER</u>; }
`,
  "actions.ts": `"use server";
import { FIELDS } from "./fields";
export async function check() { return "fields:" + FIELDS.length; }
export async function renderWidget() {
  try { FIELDS[0].component({}); return "no error"; } catch (error) { return error.message; }
}
export async function renderExtra() {
  try { FIELDS[0].extra({}); return "no error"; } catch (error) { return error.message; }
}
`,
});
const resultStub = compile(stubbed);
ok("client stub: an addon whose server action imports a client component compiles", resultStub.status === 0, resultStub.stderr);
if (resultStub.status === 0) {
  ok("client stub: the browser bundle holds the component", read(stubbed, "StubBox.mjs").includes("WIDGET_MARKER"));
  const action = read(stubbed, "actions.server.mjs");
  ok("client stub: the server action bundle holds no code of the component",
    !action.includes("WIDGET_MARKER") && !action.includes("EXTRA_MARKER"));

  const calls = ["check", "renderWidget", "renderExtra"];
  const script = `import * as actions from ${JSON.stringify(pathToFileURL(path.join(stubbed, "actions.server.mjs")).href)};
const out = {};
for (const name of ${JSON.stringify(calls)}) out[name] = await actions[name]();
console.log(JSON.stringify(out));
`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  ok("client stub: the compiled action runs", run.status === 0, run.stderr);
  if (run.status === 0) {
    const out = JSON.parse(run.stdout);
    ok("client stub: the action returns its result", out.check === "fields:1", run.stdout);
    ok("client stub: a render of the default export throws the client component error",
      out.renderWidget === "Widget.tsx is a client component. A server action cannot render it.", out.renderWidget);
    ok("client stub: a render of a named export throws the same error",
      out.renderExtra === "Widget.tsx is a client component. A server action cannot render it.", out.renderExtra);
    ok("client stub: a client file outside the addon src is not replaced", action.includes("OUTSIDE_MARKER"));
  }
}

console.log("custom control in an addon");
// The host resolves `nextpress` through a link in node_modules, so the compiled action finds its exports in dist.
mkdirSync(path.join(ROOT, "node_modules"), { recursive: true });
const hostLink = path.join(ROOT, "node_modules", "nextpress");
if (!existsSync(hostLink)) symlinkSync(path.resolve("."), hostLink, "junction");

const customControl = addon("customctl", {
  "manifest.json": { name: "customctl", pageElements: [{ name: "ratingbox", renderFile: "RatingBox.tsx" }] },
  "RatingInput.tsx": `"use client";
export default function RatingInput({ name, max }) {
  return <input type="range" name={name} max={max} data-marker="RATING_INPUT_MARKER" />;
}
`,
  "ratingControl.ts": `import { defineCustomControl } from "nextpress/exports/form";
import RatingInput from "./RatingInput";

export function ratingControl(settings) {
  return defineCustomControl("custom:rating", settings, {
    component: RatingInput,
    hasShape: (value) => typeof value === "number",
    shapeError: "Must be a number.",
    rules: (control, value) => (value > control.max ? "Must be at most " + control.max : undefined),
    empty: () => null,
  });
}
`,
  "fields.ts": `import { ratingControl } from "./ratingControl";
export const FIELDS = [{ label: "Rating", control: ratingControl({ name: "rating", max: 5, required: true }) }];
`,
  "RatingBox.tsx": `import { ClassicNextpressForm } from "nextpress/exports/form";
import { FIELDS } from "./fields";
export default function RatingBox() { return <ClassicNextpressForm target="/x" fields={FIELDS} />; }
`,
  "actions.ts": `"use server";
import { FIELDS } from "./fields";
export async function checkRating(value) { return FIELDS[0].control.validate(value) ?? "ok"; }
`,
});
const resultCustom = compile(customControl);
ok("custom control: an addon with a custom control in a form and in a server action compiles", resultCustom.status === 0, resultCustom.stderr);
if (resultCustom.status === 0) {
  ok("custom control: the browser bundle holds the component", read(customControl, "RatingBox.mjs").includes("RATING_INPUT_MARKER"));
  const action = read(customControl, "actions.server.mjs");
  ok("custom control: the server action bundle holds no code of the component", !action.includes("RATING_INPUT_MARKER"));
  ok("custom control: the server action bundle holds the check", action.includes("Must be at most"));

  // The host publishes React and Next before an addon loads. The runner does the same for the barrel in dist.
  // A check renders nothing, so the Next parts are stand-ins.
  const script = `globalThis.__REACT__ = await import("react");
globalThis.__REACT_JSX_RUNTIME__ = await import("react/jsx-runtime");
globalThis.__REACT_DOM__ = await import("react-dom");
globalThis.__NEXT_NAVIGATION__ = {};
globalThis.__NEXT_LINK__ = () => null;
globalThis.__NEXT_DYNAMIC__ = () => () => null;
const { checkRating } = await import(${JSON.stringify(pathToFileURL(path.join(customControl, "actions.server.mjs")).href)});
const values = [undefined, "x", 9, 4];
console.log(JSON.stringify(await Promise.all(values.map((value) => checkRating(value)))));
`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  ok("custom control: the compiled action runs", run.status === 0, run.stderr);
  if (run.status === 0) {
    ok("custom control: the compiled action returns the field error of the custom control",
      run.stdout.trim() === JSON.stringify(["This field is required.", "Must be a number.", "Must be at most 5", "ok"]), run.stdout);
  }
}

console.log("server action file with a non-function export");
const actb = addon("actb", {
  "manifest.json": { name: "actb" },
  "actions.ts": `"use server";\nexport async function greet() { return 1; }\nexport const LIMIT = 5;\n`,
});
fails("server actions: a non-function export fails and names it", actb, 'export "LIMIT"');

console.log("Tailwind classes in an element");
const tw = addon("twa", {
  "manifest.json": {
    name: "twa",
    pageElements: [
      { name: "twbox", renderFile: "TwBox.tsx" },
      { name: "twplain", renderFile: "TwPlain.tsx" },
      { name: "twmodule", renderFile: "TwModule.tsx" },
      { name: "twcustom", renderFile: "TwCustom.tsx" },
    ],
  },
  "TwBox.tsx": `import "./TwBox.css";
export default function TwBox() {
  return <div className="my-own p-4 bg-gray-500 bg-primary dark:bg-gray-900 aspect-video @container" />;
}
`,
  "TwBox.css": ".my-own { color: purple; }\n",
  "TwPlain.tsx": "export default function TwPlain() { return <div className=\"plain\" />; }\n",
  "TwCustom.tsx": `import "./TwCustom.css";
export default function TwCustom() { return <div className="custom-only" />; }
`,
  "TwCustom.css": ".custom-only { color: purple; }\n",
  "TwModule.module.css": ".panel { color: teal; }\n",
  "TwModule.tsx": `import s from "./TwModule.module.css";
export default function TwModule() { return <div className={s.panel} />; }
`,
});

const resultTw = compile(tw);
ok("tailwind: compiles", resultTw.status === 0, resultTw.stderr);

if (resultTw.status === 0) {
  const css = read(tw, "TwBox.css");
  ok("tailwind: padding rule", /\.p-4\{/.test(css), css);
  ok("tailwind: color rule reads the page variable", /\.bg-gray-500\{[^}]*var\(--color-gray-500/.test(css), css);
  ok("tailwind: dark rule follows the dark and light classes",
    css.includes(String.raw`dark\:bg-gray-900:is(.dark,.dark *)`) &&
      css.includes(String.raw`dark\:bg-gray-900:not(.light,.light *)`), css);
  ok("tailwind: aspect rule", /\.aspect-video\{/.test(css), css);
  ok("tailwind: container rule", css.includes(String.raw`.\@container{container-type:inline-size}`), css);
  ok("tailwind: the custom class is kept", css.includes(".my-own{color:purple}"), css);
  ok("tailwind: no variable block", !/--color-gray-500:/.test(css) && !css.includes(":root"), css);
  ok("tailwind: a site color rule reads the page variable", /\.bg-primary\{[^}]*var\(--color-primary\)/.test(css), css);
  ok("tailwind: the site color variable is not declared", !/--color-primary:/.test(css), css);
  ok("tailwind: no reset", !css.includes("box-sizing:border-box"), css);

  ok("tailwind: an element with no class has no stylesheet", !existsSync(path.join(tw, "TwPlain.css")));
  const moduleCss = read(tw, "TwModule.css");
  ok("tailwind: custom CSS with no Tailwind class stays exactly as it is",
    read(tw, "TwCustom.css") === ".custom-only{color:purple}", read(tw, "TwCustom.css"));
  ok("tailwind: a CSS module stays as it is", /_panel\{color:teal\}/.test(moduleCss), moduleCss);
  ok("tailwind: a class that no entry uses is not in a file", !/\.p-4\{/.test(moduleCss), moduleCss);
}

console.log("relative addon folder");
{
  const dir = addon("relative", {
    "manifest.json": { name: "relative", pageElements: [{ name: "relbox", renderFile: "RelBox.tsx" }] },
    "RelBox.tsx": 'export default function RelBox() { return <div className="p-4" />; }\n',
  });
  const result = compile(path.relative(process.cwd(), dir));
  ok("relative: compiles", result.status === 0, result.stderr);
  const css = existsSync(path.join(dir, "RelBox.css")) ? read(dir, "RelBox.css") : "";
  ok("relative: a folder given relative to the current folder still gets the Tailwind rules", /\.p-4\{/.test(css), css || "no RelBox.css");
}

console.log("theme variable fallbacks");
const FALLBACK_TSX = (name) => `import "./${name}.css";
export default function ${name}() { return <div className="own bg-zinc-200 p-4 shadow-sm" />; }
`;
const FALLBACK_CSS = ".own { text-align: var(--np-align, left); color: var(--color-red-500, red); }\n";
const fb = addon("fallbacks", {
  "manifest.json": {
    name: "fallbacks",
    header: { renderFile: "Header.tsx" },
    pageElements: [{ name: "fbbox", renderFile: "FbBox.tsx" }],
    adminMenuPages: [{ path: "fb", menuLabel: "Fb", filePath: "FbAdmin.tsx" }],
  },
  "Header.tsx": FALLBACK_TSX("Header"),
  "Header.css": FALLBACK_CSS,
  "FbBox.tsx": FALLBACK_TSX("FbBox"),
  "FbBox.css": FALLBACK_CSS,
  "FbAdmin.tsx": FALLBACK_TSX("FbAdmin"),
  "FbAdmin.css": FALLBACK_CSS,
});
{
  const result = compile(fb);
  ok("fallbacks: compiles", result.status === 0, result.stderr);
  for (const entry of ["FbBox", "Header"]) {
    const css = result.status === 0 ? read(fb, `${entry}.css`) : "";
    ok(`fallbacks: ${entry} reads a theme variable without its fallback`,
      css.includes("var(--color-zinc-200)") && css.includes("var(--spacing)") && css.includes("color:var(--color-red-500)"), css);
    ok(`fallbacks: ${entry} keeps the fallback of an author variable`, css.includes("var(--np-align,left)"), css);
    ok(`fallbacks: ${entry} keeps the fallback of a Tailwind internal variable`, /var\(--tw-[a-z-]+,/.test(css), css);
  }
  const admin = result.status === 0 ? read(fb, "FbAdmin.css") : "";
  ok("fallbacks: an admin page keeps its theme fallbacks, since the cpanel does not write every theme variable",
    admin.includes("var(--color-zinc-200,") && admin.includes("var(--color-red-500,red)"), admin);
}

console.log("control factories");
const factoryForm = addon("factoryform", {
  "manifest.json": { name: "factoryform", pageElements: [{ name: "factorybox", renderFile: "FactoryBox.tsx" }] },
  "FactoryBox.tsx": `import { NextpressForm, textControl, numberControl } from "nextpress/exports/form";
export default function FactoryBox() {
  const fields = [
    { label: "Name", control: textControl({ name: "name", required: true }) },
    { label: "Age", control: numberControl({ name: "age" }) },
  ];
  return <NextpressForm target="/x" fields={fields} />;
}
`,
});
const resultFactory = compile(factoryForm);
ok("factories: an addon form that imports factories compiles", resultFactory.status === 0, resultFactory.stderr);
if (resultFactory.status === 0) {
  // One text that only the component of that control holds.
  const OTHER_CONTROLS = ["datetime-local", "Select a time", "np-file-list", "flex items-center gap-2 text-gray-400"];
  for (const file of ["FactoryBox.mjs", "FactoryBox.server.mjs"]) {
    const bundle = read(factoryForm, file);
    ok(`factories: ${file} holds the factory parts`, bundle.includes("emptyValue"));
    const found = OTHER_CONTROLS.filter((text) => bundle.includes(text));
    ok(`factories: ${file} holds no component of the controls the form does not import`, found.length === 0, found.join());
  }
}

console.log("control factories, every type");
const allForm = addon("allfactories", {
  "manifest.json": { name: "allfactories", pageElements: [{ name: "allbox", renderFile: "AllBox.tsx" }] },
  "AllBox.tsx": `import { NextpressForm, colorControl, filepickerControl, htmlControl, repeaterControl, svgControl, textControl } from "nextpress/exports/form";
export default function AllBox() {
  const fields = [
    { label: "Color", control: colorControl({ name: "color" }) },
    { label: "Logo", control: filepickerControl({ name: "logo" }) },
    { label: "Markup", control: htmlControl({ name: "markup" }) },
    { label: "Icon", control: svgControl({ name: "icon" }) },
    { label: "Links", control: repeaterControl({ name: "links", fields: [{ key: "label", control: textControl({ name: "label" }) }] }) },
  ];
  return <NextpressForm target="/x" fields={fields} />;
}
`,
});
const resultAll = compile(allForm);
ok("all factories: an addon form with a color, a file picker, a code control and a repeater compiles", resultAll.status === 0, resultAll.stderr);
if (resultAll.status === 0) {
  const client = read(allForm, "AllBox.mjs");
  ok("all factories: the browser bundle calls the media actions of the host", client.includes("__NEXTPRESS_HOST_ACTIONS__"));
  ok("all factories: the browser bundle loads a code control with the next/dynamic of the host", client.includes("__NEXT_DYNAMIC__"));
  const HOST_ONLY = ["canCurrentUserListMedia", "presignUploadTicket", "drizzle"];
  const leaked = HOST_ONLY.filter((text) => client.includes(text));
  ok("all factories: the browser bundle holds no server code of the host", leaked.length === 0, leaked.join());
  ok("all factories: the React default import has the React members", client.includes("new Proxy"));
}

console.log("input control components");
const controlsBox = addon("controlsbox", {
  "manifest.json": { name: "controlsbox", pageElements: [{ name: "controlsbox", renderFile: "ControlsBox.tsx" }] },
  "ControlsBox.tsx": `"use client";
import { useState } from "react";
import { TextControl, NumberControl } from "nextpress/exports/input-controls";
export default function ControlsBox() {
  const [name, setName] = useState("");
  const [age, setAge] = useState(0);
  return (
    <div>
      <TextControl type="text" name="name" value={name} onChange={setName} />
      <NumberControl type="number" name="age" value={age} onChange={setAge} />
    </div>
  );
}
`,
});
const resultControls = compile(controlsBox);
ok("input controls: an addon that imports control components compiles", resultControls.status === 0, resultControls.stderr);
if (resultControls.status === 0) {
  // The element is a client component, so only the browser bundle holds the controls.
  // One text that only the component of each control holds. Property names survive the minify.
  const IMPORTED_CONTROLS = { TextControl: "autoComplete:", NumberControl: "step:" };
  const OTHER_CONTROLS = ["datetime-local", "Select a time", "np-file-list", "flex items-center gap-2 text-gray-400"];
  const bundle = read(controlsBox, "ControlsBox.mjs");
  for (const [control, text] of Object.entries(IMPORTED_CONTROLS)) {
    ok(`input controls: the browser bundle holds ${control}`, bundle.includes(text));
  }
  const found = OTHER_CONTROLS.filter((text) => bundle.includes(text));
  ok("input controls: the browser bundle holds no component that the addon does not import", found.length === 0, found.join());
}

console.log("manifest type and version");
const typeCases = [
  ["a missing type", { name: "notype", version: "1.0.0" }, 'manifest "type"'],
  ["a wrong type", { name: "badtype", type: "widget", version: "1.0.0" }, 'manifest "type"'],
  ["a missing version", { name: "nover", type: "plugin" }, 'manifest "version"'],
  ["a version that is not semver", { name: "badver", type: "plugin", version: "1.0" }, 'manifest "version"'],
];
for (const [label, manifest, message] of typeCases) {
  const result = compile(rawAddon(manifest.name, { "manifest.json": manifest }));
  ok(`${label} fails`, result.status !== 0 && result.stderr.includes(message), result.stderr);
}
const identity = addon("identity", { "manifest.json": { name: "identity", type: "theme", version: "2.3.4-beta" } });
ok("a valid type and version compile", compile(identity).status === 0);
const identityManifest = JSON.parse(read(identity, "manifest.json"));
ok("type and version are copied to the compiled manifest",
  identityManifest.type === "theme" && identityManifest.version === "2.3.4-beta");

// Remove the link first, so that the cleanup never reaches the repo behind it.
unlinkSync(hostLink);
rmSync(ROOT, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
