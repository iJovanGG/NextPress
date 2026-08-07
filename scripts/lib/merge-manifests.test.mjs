import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { mergeManifests } from "./merge-manifests.mjs";

// No test runner in this project yet: run with `node scripts/lib/merge-manifests.test.mjs`.
const ROOT = path.join(tmpdir(), "nextpress-merge-cases");

let pass = 0, fail = 0;

function build(files) {
  rmSync(ROOT, { recursive: true, force: true });
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(ROOT, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content));
  }
  return ROOT;
}

function ok(label, condition, detail) {
  if (condition) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label}${detail ? ` -- ${detail}` : ""}`); }
}

function throws(label, files, fragment) {
  try {
    mergeManifests(build(files));
    fail++; console.log(`  FAIL  ${label} -- did not throw`);
  } catch (error) {
    const hit = error.message.includes(fragment);
    if (hit) { pass++; console.log(`  PASS  ${label}`); }
    else { fail++; console.log(`  FAIL  ${label} -- got: ${error.message}`); }
  }
}

console.log("\n-- merge --");

// Fragment-relative renderFile gets its folder prepended.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "components/manifest.json": {
      pageElements: [{ name: "a", renderFile: "A.tsx" }],
    },
  }));
  ok("renderFile prepended", m.pageElements[0].renderFile === "components/A.tsx",
    m.pageElements[0].renderFile);
}

// Depth: a nested fragment prepends its whole folder path.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "a/b/manifest.json": { pageElements: [{ name: "deep", renderFile: "C.tsx" }] },
  }));
  ok("depth prepend", m.pageElements[0].renderFile === "a/b/C.tsx",
    m.pageElements[0].renderFile);
}

// A file picker field is plain data, so it passes through as declared.
{
  const field = { key: "photo", type: "filepicker", mediaTypes: ["image/png"] };
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      pageElements: [{ name: "a", renderFile: "A.tsx", settings: [field] }],
      pageTypes: [{ name: "t", pageOptions: [field] }],
    },
  }));
  ok("filepicker setting kept",
    JSON.stringify(m.pageElements[0].settings) === JSON.stringify([field]),
    JSON.stringify(m.pageElements[0].settings));
  ok("filepicker page option kept",
    m.pageOptions[0].type === "filepicker"
      && JSON.stringify(m.pageOptions[0].mediaTypes) === JSON.stringify(["image/png"]),
    JSON.stringify(m.pageOptions[0]));
}

// Handler: only the file half is relocated, the function half is untouched.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "api/manifest.json": {
      apiRoutes: [{ path: "x", handler: "file:api.server.mjs;function:go" }],
    },
  }));
  ok("handler path prepended",
    m.apiRoutes[0].handler === "file:api/api.server.mjs;function:go",
    m.apiRoutes[0].handler);
}

// subPages: hoisted out to their own key, with the parent's path joined on.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      adminMenuPages: [{
        path: "list", menuLabel: "List", filePath: "L.tsx",
        subPages: [{ path: "new", filePath: "N.tsx" }],
      }],
    },
  }));
  ok("subPage hoisted to adminMenuSubPages", m.adminMenuSubPages.length === 1,
    JSON.stringify(m.adminMenuSubPages));
  ok("subPage path joined", m.adminMenuSubPages[0].path === "list/new",
    m.adminMenuSubPages[0].path);
  ok("hoisted page keeps no subPages", m.adminMenuPages[0].subPages === undefined,
    JSON.stringify(m.adminMenuPages[0]));
}

// The parent's adminMenuKey is stamped onto each child it hoists.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      adminMenuPages: [{
        path: "list", adminMenuKey: "blog", menuLabel: "List", filePath: "L.tsx",
        subPages: [{ path: "new", filePath: "N.tsx" }],
      }],
    },
  }));
  ok("parentKey injected from adminMenuKey",
    m.adminMenuSubPages[0].parentKey === "blog", m.adminMenuSubPages[0].parentKey);
}

// A child naming its own parentKey attaches there instead.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      adminMenuPages: [{
        path: "list", adminMenuKey: "blog", menuLabel: "List", filePath: "L.tsx",
        subPages: [{ path: "s", parentKey: "options", filePath: "S.tsx" }],
      }],
    },
  }));
  ok("explicit parentKey on a nested child wins",
    m.adminMenuSubPages[0].parentKey === "options", m.adminMenuSubPages[0].parentKey);
}

// A standalone subPage is written in full: no parent path is joined on.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      adminMenuSubPages: [
        { path: "settings", parentKey: "options", menuLabel: "S", filePath: "S.tsx" },
      ],
    },
  }));
  ok("standalone subPage path not joined",
    m.adminMenuSubPages[0].path === "settings", m.adminMenuSubPages[0].path);
}

// migrations singleton is a path and gets prepended.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "db/manifest.json": { migrations: "migrations" },
  }));
  ok("migrations prepended", m.migrations === "db/migrations", m.migrations);
}

// Root-only manifest still works unchanged (backwards compatibility).
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p", version: "1", pageElements: [{ name: "a", renderFile: "A.tsx" }],
    },
  }));
  ok("root-only unchanged",
    m.pageElements[0].renderFile === "A.tsx" && m.name === "p" && m.version === "1");
}

// Empty fragment and {} are both fine.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", pageElements: [{ name: "a", renderFile: "A.tsx" }] },
    "empty/manifest.json": {},
  }));
  ok("empty fragment ok", m.pageElements.length === 1);
}

// Arrays concatenate across fragments.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", pageElements: [{ name: "root", renderFile: "R.tsx" }] },
    "a/manifest.json": { pageElements: [{ name: "x", renderFile: "X.tsx" }] },
    "b/manifest.json": { pageElements: [{ name: "y", renderFile: "Y.tsx" }] },
  }));
  ok("arrays concatenated", m.pageElements.map((e) => e.name).join(",") === "root,x,y",
    m.pageElements.map((e) => e.name).join(","));
}

console.log("\n-- errors --");

throws("identity in fragment",
  { "manifest.json": { name: "p" }, "a/manifest.json": { name: "nope" } },
  "belongs in the root manifest");

throws("layout defaults in a fragment",
  {
    "manifest.json": { name: "p" },
    "a/manifest.json": { layoutDefaults: [{ pageType: "post", content: "a.json" }] },
  },
  "belongs in the root manifest");

throws("two singletons",
  {
    "manifest.json": { name: "p" },
    "a/manifest.json": { migrations: "m" },
    "b/manifest.json": { migrations: "m" },
  },
  "declared twice");

throws("root + fragment singleton",
  { "manifest.json": { name: "p", migrations: "m" }, "a/manifest.json": { migrations: "m" } },
  "declared twice");

throws("duplicate element name across fragments",
  {
    "manifest.json": { name: "p" },
    "a/manifest.json": { pageElements: [{ name: "dup", renderFile: "A.tsx" }] },
    "b/manifest.json": { pageElements: [{ name: "dup", renderFile: "B.tsx" }] },
  },
  'duplicate name "dup"');

throws("duplicate api route path",
  {
    "manifest.json": {
      name: "p",
      apiRoutes: [
        { path: "x", handler: "file:a.server.mjs;function:f" },
        { path: "x", handler: "file:b.server.mjs;function:g" },
      ],
    },
  },
  'duplicate path "x"');

throws("duplicate admin path after joining",
  {
    "manifest.json": {
      name: "p",
      adminMenuPages: [
        {
          path: "list", menuLabel: "L", filePath: "L.tsx",
          subPages: [{ path: "new", filePath: "N.tsx" }],
        },
        { path: "list/new", menuLabel: "O", filePath: "O.tsx" },
      ],
    },
  },
  'duplicate path "list/new"');

throws("a top-level admin page needs a menuLabel",
  {
    "manifest.json": {
      name: "p",
      adminMenuPages: [{ path: "list", filePath: "L.tsx" }],
    },
  },
  "needs a non-empty menuLabel");

throws("duplicate adminMenuKey within one manifest",
  {
    "manifest.json": {
      name: "p",
      adminMenuPages: [
        { path: "a", adminMenuKey: "k", menuLabel: "A", filePath: "A.tsx" },
        { path: "b", adminMenuKey: "k", menuLabel: "B", filePath: "B.tsx" },
      ],
    },
  },
  'duplicate adminMenuKey "k"');

throws("the old adminPages key is gone",
  {
    "manifest.json": { name: "p", adminPages: [{ path: "list", filePath: "L.tsx" }] },
  },
  'unknown manifest key "adminPages"');

throws("malformed JSON names the fragment",
  { "manifest.json": { name: "p" }, "bad/manifest.json": "{ not json" },
  "bad/manifest.json: invalid JSON");

throws("unknown key",
  { "manifest.json": { name: "p" }, "a/manifest.json": { bogus: [] } },
  'unknown manifest key "bogus"');

throws("array key given a non-array",
  { "manifest.json": { name: "p", pageElements: {} } },
  "must be an array");

throws("missing root manifest", { "a/manifest.json": { pageElements: [] } },
  "No root manifest");

console.log("\n-- page types --");

// Groups and options nested in a type are promoted with the type stamped on.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      pageTypes: [{
        name: "blogPost",
        label: "Blog Post",
        pageOptionGroups: [{ name: "seo", label: "SEO",
          options: [{ key: "metaTitle", type: "text" }] }],
        pageOptions: [{ key: "featured", type: "boolean" }],
      }],
    },
  }));

  ok("type keeps only its own fields",
    m.pageTypes.length === 1 && m.pageTypes[0].pageOptionGroups === undefined
      && m.pageTypes[0].pageOptions === undefined,
    JSON.stringify(m.pageTypes[0]));

  ok("nested group promoted with pageType",
    m.pageOptionGroups.length === 1
      && m.pageOptionGroups[0].pageType === "blogPost"
      && m.pageOptionGroups[0].options === undefined,
    JSON.stringify(m.pageOptionGroups));

  const meta = m.pageOptions.find((o) => o.key === "metaTitle");
  ok("option nested two deep carries pageType and group",
    meta?.pageType === "blogPost" && meta?.group === "seo",
    JSON.stringify(meta));

  const featured = m.pageOptions.find((o) => o.key === "featured");
  ok("ungrouped nested option has no group",
    featured?.pageType === "blogPost" && featured?.group === undefined,
    JSON.stringify(featured));
}

// The bug this shape exists to prevent: a loader nested two levels deep still
// gets its fragment folder prepended, because it is flat before relocate runs.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "seo/manifest.json": {
      pageTypes: [{
        name: "t",
        pageOptionGroups: [{ name: "g",
          options: [{ key: "kind", type: "select",
                      options: "file:choices.mjs;function:kinds" }] }],
      }],
    },
  }));
  ok("nested select loader gets fragment prefix",
    m.pageOptions[0].options === "file:seo/choices.mjs;function:kinds",
    m.pageOptions[0].options);
}

// Nested and sibling authoring are two ways to write the same thing.
{
  const nested = mergeManifests(build({
    "manifest.json": { name: "p", pageTypes: [{ name: "t",
      pageOptionGroups: [{ name: "g", label: "G",
        options: [{ key: "k", type: "text" }] }] }] },
  }));
  const sibling = mergeManifests(build({
    "manifest.json": { name: "p",
      pageTypes: [{ name: "t" }],
      pageOptionGroups: [{ pageType: "t", name: "g", label: "G",
        options: [{ key: "k", type: "text" }] }] },
  }));
  // Compared field by field: the two spread their keys in a different order,
  // which JSON.stringify would see as a difference and a consumer never would.
  const same = (a, b) =>
    a.length === b.length &&
    a.every((entry, i) =>
      Object.keys(entry).length === Object.keys(b[i]).length &&
      Object.keys(entry).every((k) => entry[k] === b[i][k]));

  ok("nested and sibling authoring agree",
    same(nested.pageOptions, sibling.pageOptions)
      && same(nested.pageOptionGroups, sibling.pageOptionGroups),
    JSON.stringify(nested.pageOptionGroups) + " vs " + JSON.stringify(sibling.pageOptionGroups));
}

// Two fragments contributing to one tab merge rather than collide.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "a/manifest.json": { pageOptionGroups: [{ pageType: "t", name: "seo",
      options: [{ key: "one", type: "text" }] }] },
    "b/manifest.json": { pageOptionGroups: [{ pageType: "t", name: "seo",
      options: [{ key: "two", type: "text" }] }] },
  }));
  ok("same group name from two fragments merges",
    m.pageOptionGroups.length === 2 && m.pageOptions.length === 2,
    JSON.stringify(m.pageOptions.map((o) => o.key)));
}

// Term options nested in a taxonomy are promoted with the taxonomy stamped on.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      taxonomies: [{
        name: "category", slug: "category", pageTypes: [],
        termOptions: [{ key: "color", type: "text" }],
      }],
    },
  }));

  ok("taxonomy keeps only its own fields",
    m.taxonomies.length === 1 && m.taxonomies[0].termOptions === undefined,
    JSON.stringify(m.taxonomies[0]));
  ok("nested term option promoted with taxonomy",
    m.termOptions?.length === 1 && m.termOptions[0].taxonomy === "category",
    JSON.stringify(m.termOptions));
}

{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      taxonomies: [{
        name: "category", slug: "category", pageTypes: [],
        termOptions: [{ key: "color", type: "text", category: "Look", routableOnly: true }],
      }],
    },
  }));

  ok("term option keeps its category and routableOnly",
    m.termOptions[0].category === "Look" && m.termOptions[0].routableOnly === true,
    JSON.stringify(m.termOptions));
}

// Taxonomy options nested in a taxonomy are promoted the same way.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      taxonomies: [{
        name: "category", slug: "category", pageTypes: [],
        taxonomyOptions: [{ key: "banner", type: "text", category: "Look" }],
      }],
    },
  }));

  ok("taxonomy drops its nested taxonomyOptions",
    m.taxonomies[0].taxonomyOptions === undefined,
    JSON.stringify(m.taxonomies[0]));
  ok("nested taxonomy option promoted with taxonomy and category",
    m.taxonomyOptions?.length === 1 && m.taxonomyOptions[0].taxonomy === "category" &&
      m.taxonomyOptions[0].category === "Look",
    JSON.stringify(m.taxonomyOptions));
}

throws("nested taxonomy option may not declare taxonomy",
  { "manifest.json": { name: "p", taxonomies: [{ name: "category", slug: "category", pageTypes: [],
      taxonomyOptions: [{ taxonomy: "other", key: "k", type: "text" }] }] } },
  "may not declare taxonomy");

throws("nested taxonomy options must be an array",
  { "manifest.json": { name: "p", taxonomies: [{ name: "category", slug: "category", pageTypes: [],
      taxonomyOptions: {} }] } },
  "taxonomyOptions must be an array");

{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", taxonomyOptions: [{ taxonomy: "*", key: "k", type: "text" }] },
    "a/manifest.json": { taxonomyOptions: [{ taxonomy: "category", key: "j", type: "text" }] },
  }));

  ok("top-level taxonomy options merge across fragments",
    m.taxonomyOptions.map((o) => o.key).join() === "k,j",
    JSON.stringify(m.taxonomyOptions));
}

throws("nested term option may not declare taxonomy",
  { "manifest.json": { name: "p", taxonomies: [{ name: "category", slug: "category", pageTypes: [],
      termOptions: [{ taxonomy: "other", key: "k", type: "text" }] }] } },
  "may not declare taxonomy");

// Provenance survives a flatten: the error names the fragment, not the root.
throws("duplicate page type names its fragment",
  { "manifest.json": { name: "p" },
    "a/manifest.json": { pageTypes: [{ name: "dup" }] },
    "b/manifest.json": { pageTypes: [{ name: "dup" }] } },
  "b/manifest.json");

throws("nested option may not declare pageType",
  { "manifest.json": { name: "p", pageTypes: [{ name: "t",
      pageOptions: [{ pageType: "other", key: "k", type: "text" }] }] } },
  "may not declare pageType");

throws("nested group may not declare pageType",
  { "manifest.json": { name: "p", pageTypes: [{ name: "t",
      pageOptionGroups: [{ pageType: "other", name: "g" }] }] } },
  "may not declare pageType");

throws("group options must be an array",
  { "manifest.json": { name: "p",
      pageOptionGroups: [{ pageType: "t", name: "g", options: {} }] } },
  "options must be an array");

console.log("\n-- taxonomies --");

// Every capability key left out becomes manage_terms; nothing is declared.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", taxonomies: [{ name: "cat", pageTypes: ["t"] }] },
  }));
  ok("taxonomy capabilities default to manage_terms",
    JSON.stringify(m.taxonomies[0].capabilities) ===
      JSON.stringify({ manage: "manage_terms", edit: "manage_terms", delete: "manage_terms", assign: "manage_terms" }),
    JSON.stringify(m.taxonomies[0].capabilities));
  ok("no capability declared for the default", m.capabilities === undefined,
    JSON.stringify(m.capabilities));
}

// A custom name is declared once, however many taxonomies or keys use it, and not
// at all when the addon declares it itself.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      capabilities: [{ name: "own_cap", label: "Own" }],
      taxonomies: [
        { name: "cat", pluralLabel: "Categories", pageTypes: ["t"],
          capabilities: { manage: "manage_cats", edit: "manage_cats", delete: "own_cap" } },
        { name: "tag", pageTypes: ["t"], capabilities: { manage: "manage_cats" } },
      ],
    },
  }));
  ok("custom taxonomy capability declared once",
    JSON.stringify(m.capabilities) ===
      JSON.stringify([{ name: "own_cap", label: "Own" }, { name: "manage_cats", label: "Manage Categories" }]),
    JSON.stringify(m.capabilities));
}

throws("unknown taxonomy capability key",
  { "manifest.json": { name: "p", taxonomies: [{ name: "cat", pageTypes: [], capabilities: { view: "x" } }] } },
  "unknown capability key");

throws("duplicate taxonomy name",
  { "manifest.json": { name: "p", taxonomies: [{ name: "cat", pageTypes: [] }, { name: "cat", pageTypes: [] }] } },
  "duplicate name");

console.log("\n-- mail templates --");

// A "file:" content path is relocated; inline text is left alone.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "mails/manifest.json": {
      mailTemplates: [{
        name: "p:hello", label: "Hello", mailFields: [], defaultSubject: "Hi",
        defaultContent: { html: "file:hello.html", text: "Hello there" },
      }],
    },
  }));
  ok("mail html file prepended",
    m.mailTemplates[0].defaultContent.html === "file:mails/hello.html",
    m.mailTemplates[0].defaultContent.html);
  ok("mail inline text untouched",
    m.mailTemplates[0].defaultContent.text === "Hello there",
    m.mailTemplates[0].defaultContent.text);
}

throws("duplicate mail template name",
  { "manifest.json": { name: "p", mailTemplates: [{ name: "p:a" }, { name: "p:a" }] } },
  "duplicate name");

console.log("\n-- colors --");

// Joined across fragments; a duplicate name in the merged result is refused.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", colors: [{ name: "brand", label: "Brand", default: "#ff0000" }] },
    "styles/manifest.json": { colors: [{ name: "brand-dark", label: "Brand, dark" }] },
  }));
  ok("colors merged", m.colors.map((c) => c.name).join() === "brand,brand-dark", JSON.stringify(m.colors));
}

throws("duplicate color name across fragments",
  {
    "manifest.json": { name: "p", colors: [{ name: "brand", label: "Brand" }] },
    "styles/manifest.json": { colors: [{ name: "brand", label: "Brand 2" }] },
  },
  "duplicate name");

console.log("\n-- stylesheets and metatags --");

// Joined across fragments; a path url and a process get the folder, an outside
// url does not.
{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      stylesheets: [{ name: "font", location: "client", type: "static", url: "https://fonts.example/a.css" }],
      metaTags: [{ location: "client", type: "static", metaType: "name", metaKey: "robots", metaValue: "all" }],
    },
    "styles/manifest.json": {
      stylesheets: [
        { name: "base", location: "client", type: "static", url: "base.css" },
        { name: "proto", location: "client", type: "static", url: "//cdn.example/b.css" },
        { name: "plain", location: "client", type: "static", url: "http://cdn.example/c.css" },
        { name: "pick", location: "client", type: "dynamic", process: "file:pick.ts;function:pick" },
      ],
      metaTags: [{ location: "client", type: "dynamic", metaType: "property", metaKey: "og:title", process: "file:og.ts;function:title" }],
    },
  }));
  ok("stylesheets merged", m.stylesheets.map((s) => s.name).join() === "font,base,proto,plain,pick",
    JSON.stringify(m.stylesheets));
  ok("https url untouched", m.stylesheets[0].url === "https://fonts.example/a.css", m.stylesheets[0].url);
  ok("path url prepended", m.stylesheets[1].url === "styles/base.css", m.stylesheets[1].url);
  ok("protocol-relative url untouched", m.stylesheets[2].url === "//cdn.example/b.css", m.stylesheets[2].url);
  ok("http url untouched", m.stylesheets[3].url === "http://cdn.example/c.css", m.stylesheets[3].url);
  ok("stylesheet process prepended",
    m.stylesheets[4].process === "file:styles/pick.ts;function:pick", m.stylesheets[4].process);
  ok("metatags merged", m.metaTags.length === 2, JSON.stringify(m.metaTags));
  ok("metatag process prepended",
    m.metaTags[1].process === "file:styles/og.ts;function:title", m.metaTags[1].process);
}

{
  const m = mergeManifests(build({
    "manifest.json": {
      name: "p",
      topbarItems: [{ name: "a", targetType: "*", process: "file:a.ts;function:a" }],
    },
    "bar/manifest.json": {
      topbarItems: [{ name: "b", targetType: ["pageType:post"], process: "file:b.ts;function:b" }],
    },
  }));
  ok("topbar items merged", m.topbarItems.map((i) => i.name).join() === "a,b", JSON.stringify(m.topbarItems));
  ok("topbar process prepended",
    m.topbarItems[1].process === "file:bar/b.ts;function:b", m.topbarItems[1].process);
}

throws("duplicate topbar item name",
  { "manifest.json": { name: "p", topbarItems: [{ name: "a" }, { name: "a" }] } },
  "duplicate name");

throws("topbarItems inside a page element",
  { "manifest.json": { name: "p", pageElements: [{ name: "e", renderFile: "E.tsx", topbarItems: [] }] } },
  "top-level");

{
  const m = mergeManifests(build({
    "manifest.json": { name: "p", specialPages: [{ name: "cart", label: "Cart" }] },
    "pages/manifest.json": { specialPages: [{ name: "profile", label: "Profile" }] },
  }));
  ok("special pages merged", m.specialPages.map((i) => i.name).join() === "cart,profile", JSON.stringify(m.specialPages));
}

throws("duplicate special page name",
  { "manifest.json": { name: "p", specialPages: [{ name: "a" }, { name: "a" }] } },
  "duplicate name");

throws("duplicate stylesheet name",
  { "manifest.json": { name: "p", stylesheets: [{ name: "a", url: "a.css" }, { name: "a", url: "b.css" }] } },
  "duplicate name");

throws("stylesheets inside a page element",
  { "manifest.json": { name: "p", pageElements: [{ name: "e", renderFile: "E.tsx", stylesheets: [] }] } },
  "top-level");

throws("metaTags inside a page element",
  { "manifest.json": { name: "p", pageElements: [{ name: "e", renderFile: "E.tsx", metaTags: [] }] } },
  "top-level");

throws("stylesheets inside a nested page option",
  { "manifest.json": { name: "p", pageTypes: [{ name: "t", pageOptions: [{ key: "k", stylesheets: [] }] }] } },
  "top-level");

throws("metaTags inside a theme header",
  { "manifest.json": { name: "p", header: { renderFile: "H.tsx", metaTags: [] } } },
  "top-level");

console.log("\n-- icons --");

// A "file:" icon path is relocated; names and svg: code are left alone.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "blog/manifest.json": {
      adminMenuPages: [{ path: "list", menuLabel: "Blog", icon: "file:icons/blog.svg" }],
      pageElements: [{ name: "card", renderFile: "Card.tsx", icon: "svg:<svg></svg>" }],
      pageTypes: [{ name: "post", label: "Post", slug: "blog", adminMenuIcon: "file:post.svg" }],
      taxonomies: [{ name: "tag", pageTypes: ["post"], adminMenuIcon: "pencil" }],
    },
  }));
  ok("menu icon file prepended",
    m.adminMenuPages[0].icon === "file:blog/icons/blog.svg", m.adminMenuPages[0].icon);
  ok("element svg: icon untouched",
    m.pageElements[0].icon === "svg:<svg></svg>", m.pageElements[0].icon);
  ok("page type icon file prepended",
    m.pageTypes[0].adminMenuIcon === "file:blog/post.svg", m.pageTypes[0].adminMenuIcon);
  ok("taxonomy icon name untouched",
    m.taxonomies[0].adminMenuIcon === "pencil", m.taxonomies[0].adminMenuIcon);
}

console.log("\n-- page type layout --");

{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "blog/manifest.json": {
      pageTypes: [
        { name: "post", slug: "blog", layout: { content: "layout.json", styles: "layout.styles.json" } },
        { name: "note", slug: "note" },
      ],
    },
  }));
  ok("layout content path prepended",
    m.pageTypes[0].layout.content === "blog/layout.json", m.pageTypes[0].layout.content);
  ok("layout styles path prepended",
    m.pageTypes[0].layout.styles === "blog/layout.styles.json", m.pageTypes[0].layout.styles);
  ok("a type without a layout gains none", m.pageTypes[1].layout === undefined);
}

console.log("\n-- taxonomy archive layout --");

{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "blog/manifest.json": {
      taxonomies: [
        { name: "category", slug: "category", pageTypes: [], routable: true, archiveLayout: { content: "archive.json", styles: "archive.styles.json" } },
        { name: "tag", slug: "tag", pageTypes: [] },
      ],
    },
  }));
  ok("archive layout content path prepended",
    m.taxonomies[0].archiveLayout.content === "blog/archive.json", m.taxonomies[0].archiveLayout.content);
  ok("archive layout styles path prepended",
    m.taxonomies[0].archiveLayout.styles === "blog/archive.styles.json", m.taxonomies[0].archiveLayout.styles);
  ok("a taxonomy without an archive layout gains none", m.taxonomies[1].archiveLayout === undefined);
}

console.log("\n-- page type page template --");

{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "blog/manifest.json": {
      pageTypes: [
        { name: "post", slug: "blog", pageTemplate: { content: "start.json", styles: "start.styles.json" } },
        { name: "note", slug: "note" },
      ],
    },
  }));
  ok("page template content path prepended",
    m.pageTypes[0].pageTemplate.content === "blog/start.json", m.pageTypes[0].pageTemplate.content);
  ok("page template styles path prepended",
    m.pageTypes[0].pageTemplate.styles === "blog/start.styles.json", m.pageTypes[0].pageTemplate.styles);
  ok("a type without a page template gains none", m.pageTypes[1].pageTemplate === undefined);
}

throws("the templates key is gone",
  { "manifest.json": { name: "p", templates: [{ name: "x" }] } },
  'unknown manifest key "templates"');

console.log("\n-- skip list --");

// A manifest.json inside migrations/ is not walked.
{
  const m = mergeManifests(build({
    "manifest.json": { name: "p" },
    "db/migrations/manifest.json": { pageElements: [{ name: "ghost", renderFile: "G.tsx" }] },
  }));
  ok("migrations/ skipped", m.pageElements === undefined,
    JSON.stringify(m.pageElements));
}

rmSync(ROOT, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
