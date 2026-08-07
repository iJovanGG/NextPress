import { build, transform as transformCode } from "esbuild";
import {
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
  readFileSync,
} from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { parse as parseModule } from "acorn";
import { transform } from "lightningcss";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { mergeManifests } from "./lib/merge-manifests.mjs";
import { bootstrappedGlobals, hostClientReferences } from "./lib/bootstrapped-globals.mjs";
import { hostActions } from "./lib/host-actions.mjs";
import { browserNodeStubs } from "./lib/browser-node-stubs.mjs";
import { repoRoot, toPosix } from "./lib/repo-root.mjs";
import { OUTSIDE_URL } from "../nextpress/head/outsideUrl.mjs";
import { colorsFailures } from "../nextpress/theme-variables/colorDeclaration.mjs";
import { stylesheetFiles } from "./lib/stylesheet-files.mjs";
import { cleanSections } from "./lib/setting-sections.mjs";

// Absolute, because the Tailwind scan compares it with the absolute paths of the bundled files.
const pluginDir = process.argv[2] && path.resolve(process.argv[2]);

if (!pluginDir) {
  console.error("Usage: node scripts/compile-plugin.mjs <plugin-dir>");
  console.error("  <plugin-dir>/src/manifest.json (plus any fragments) drives the build.");
  process.exit(1);
}


// A bundled CommonJS package (a zip library, say) calls require("fs"). In an ES module the bundler's own
// stand-in for require throws on a Node module, so these builds get a real require.
const REQUIRE_SHIM = {
  js: 'import { createRequire as __npCreateRequire } from "node:module"; const require = __npCreateRequire(import.meta.url);',
};

// Resolved by Node at runtime instead of bundled: a bundled copy would give the
// plugin its own `db` (a second pool) and its own drizzle symbol keys.
// Prefix matching means adding a table to the barrel needs no edit here.
const EXTERNAL = ["nextpress/exports", "nextpress/exports/*", "drizzle-orm", "drizzle-orm/*"];

// The browser half of nextpress/exports. A client bundle cannot resolve the
// barrel -- esbuild emits a bare require for an external in IIFE output, which
// no browser can load -- so the specifier is redirected to a real source file
// and bundled normally. That file re-exports only what a plugin element may
// use, so `db` stays unreachable from the browser, and it can import devalue
// like any other module rather than the shim duplicating fetchApi by hand.
const CLIENT_EXPORTS = path.resolve("nextpress/exports/client/index.ts");

// The admin barrel is React components, so it is bundled from source for the
// same reason -- an external would emit a bare require the browser cannot load.
// React and next/* still resolve through bootstrappedGlobalsPlugin, so the
// plugin uses the host's instances.
const ADMIN_EXPORTS = path.resolve("nextpress/exports/admin/index.ts");

// The form barrel is a React component too, bundled from source in both builds for the same reason.
const FORM_EXPORTS = path.resolve("nextpress/exports/form/index.ts");

// The components barrel is React components too, bundled from source in both builds for the same reason.
const COMPONENTS_EXPORTS = path.resolve("nextpress/exports/components/index.ts");

// The input-controls barrel is React components too, bundled from source in both builds for the same reason.
const INPUT_CONTROLS_EXPORTS = path.resolve("nextpress/exports/input-controls/index.ts");

const clientExportsShimPlugin = {
  name: "client-exports-shim",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^nextpress\/exports$/ }, () => ({
      path: CLIENT_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/admin$/ }, () => ({
      path: ADMIN_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/form$/ }, () => ({
      path: FORM_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/components$/ }, () => ({
      path: COMPONENTS_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/input-controls$/ }, () => ({
      path: INPUT_CONTROLS_EXPORTS,
    }));
  },
};

// Both builds bundle the admin barrel from source. In the server build it would
// otherwise stay external, and Node cannot resolve the bare "next/navigation"
// inside dist/exports/admin/index.mjs.
const adminExportsShimPlugin = {
  name: "admin-exports-shim",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/admin$/ }, () => ({
      path: ADMIN_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/form$/ }, () => ({
      path: FORM_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/components$/ }, () => ({
      path: COMPONENTS_EXPORTS,
    }));
    pluginBuild.onResolve({ filter: /^nextpress\/exports\/input-controls$/ }, () => ({
      path: INPUT_CONTROLS_EXPORTS,
    }));
  },
};

const bootstrappedGlobalsPlugin = bootstrappedGlobals();

// esbuild names local classes "<file>_<class>" with no hash, so two addons with
// the same file collide. lightningcss hashes the addon name and path instead.
const cssModules = new Map();

function compileCssModule(file) {
  const cached = cssModules.get(file);
  if (cached) return cached;

  const relative = path.relative(srcDir, file).split("\\").join("/");
  const { code, exports } = transform({
    filename: `${manifest.name}/${relative}`,
    code: readFileSync(file),
    cssModules: { pattern: "[hash]_[local]" },
  });

  const classes = {};
  for (const [name, entry] of Object.entries(exports)) {
    const names = [entry.name];
    for (const composed of entry.composes) {
      if (composed.type === "dependency") {
        throw new Error(
          `${relative}: "composes: ${composed.name} from ${composed.specifier}" is not supported -- compose from the same file or from global`
        );
      }
      names.push(composed.name);
    }
    classes[name] = names.join(" ");
  }

  const compiled = { css: code.toString(), classes };
  cssModules.set(file, compiled);
  return compiled;
}

// A .module.css import becomes its class map plus an import of the renamed CSS,
// which esbuild then bundles as plain CSS.
const cssModulesPlugin = {
  name: "css-modules",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.module\.css$/, namespace: "file" }, (args) => ({
      contents: `import ${JSON.stringify(`css-module:${args.path}`)};
export default ${JSON.stringify(compileCssModule(args.path).classes)};`,
      loader: "js",
    }));
    pluginBuild.onResolve({ filter: /^css-module:/ }, (args) => ({
      path: args.path.slice("css-module:".length),
      namespace: "css-module",
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: "css-module" }, (args) => ({
      contents: compileCssModule(args.path).css,
      loader: "css",
      resolveDir: path.dirname(args.path),
    }));
  },
};

const CODE_FILE = /\.([tj]sx?|mjs)$/;

// The code files of the addon that an esbuild bundle holds.
function addonCodeFiles(bundledSources) {
  return Object.keys(bundledSources)
    .map((file) => path.resolve(file))
    .filter((file) => file.startsWith(srcDir + path.sep))
    .filter((file) => CODE_FILE.test(file));
}

// The CSS that Tailwind reads for an element. The theme is a reference, so no
// variable is written, and there is no reset.
function tailwindInputFor(codeFiles) {
  const stylesFile = (name) => toPosix(path.join(repoRoot, "nextpress", "styles", name));
  const scanLines = codeFiles.map((file) => `@source "${toPosix(file)}";`);

  return [
    `@import "${stylesFile("tailwind-core.css")}";`,
    '@import "tailwindcss/theme.css" layer(theme) theme(reference);',
    `@import "${stylesFile("bar-tokens.css")}" theme(reference);`,
    `@import "${stylesFile("defaultColors.css")}" theme(reference);`,
    ...scanLines,
  ].join("\n");
}

// The Tailwind rules for the classes in one bundle. Empty when it has none.
async function tailwindRulesFor(bundledSources) {
  const codeFiles = addonCodeFiles(bundledSources);
  if (codeFiles.length === 0) return "";

  const virtualFile = path.join(repoRoot, "addon-element.css");
  const result = await postcss([tailwind()]).process(tailwindInputFor(codeFiles), { from: virtualFile });
  const hasRules = result.css.includes("{");
  return hasRules ? result.css : "";
}

// The page stylesheet writes every one of these variables (theme(static)), so a
// fallback in CSS that only loads with it never applies. The cpanel CSS does not.
const THEME_VARIABLES = new Set(
  [createRequire(import.meta.url).resolve("tailwindcss/theme.css"), path.join(repoRoot, "nextpress", "styles", "bar-tokens.css"), path.join(repoRoot, "nextpress", "styles", "defaultColors.css")]
    .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/(--[\w-]+)\s*:/g)])
    .map((match) => match[1])
);

// Returns nothing to keep the variable as it is.
function withoutThemeFallback(variable) {
  if (!variable.fallback || !THEME_VARIABLES.has(variable.name.ident)) return undefined;
  return { type: "var", value: { name: { ident: variable.name.ident } } };
}

function withRules(css, rules) {
  if (!rules) return css;
  if (!css) return rules;
  return `${css}\n${rules}`;
}

// write: false, so outdir only names the outputs. esbuild refuses to emit a CSS
// import without one.
function buildOutputs(result) {
  const js = result.outputFiles.find((file) => file.path.endsWith(".js"));
  const css = result.outputFiles.find((file) => file.path.endsWith(".css"));
  return { js: js.text, css: css?.text };
}

const srcDir = path.join(pluginDir, "src");

// Every folder under src/ may carry its own manifest.json; they are walked and
// merged into one before anything is compiled, so the rest of this script sees
// a single root-relative manifest exactly as it always has.
let manifest;
try {
  manifest = mergeManifests(srcDir);
} catch (error) {
  console.error(`${pluginDir}: ${error.message}`);
  process.exit(1);
}

// The upload and the boot check read these two fields from the compiled manifest.
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const manifestType = manifest.type;
if (manifestType !== "plugin" && manifestType !== "theme") {
  console.error(`${pluginDir}: manifest "type" must be "plugin" or "theme"`);
  process.exit(1);
}
if (typeof manifest.version !== "string" || !SEMVER.test(manifest.version)) {
  console.error(`${pluginDir}: manifest "version" must be semver, like 1.2.3 or 1.2.3-beta`);
  process.exit(1);
}

// Every manifest key that points at source files, and how each entry names the
// file it references. A plugin may declare any subset -- an admin-only plugin
// has no pageElements, an element-only plugin has no admin pages. Every key is
// a flat array by this point: merge-manifests hoists nested entries out.
//
// A bundle carries no addon name: each client bundle registers under its own
// script's URL, so the same build works wherever the host serves it.
const compilableKeys = [
  { key: "pageElements", sourceField: "renderFile", pageCss: true },
  // Declared apart from pageElements so the page builder never offers one as a
  // droppable element.
  { key: "clientComponents", sourceField: "renderFile" },
  // Flat by the time they reach here: merge-manifests hoists every subPage
  // into adminMenuSubPages. Two pages may share one file, and so one bundle.
  { key: "adminMenuPages", sourceField: "filePath" },
  { key: "adminMenuSubPages", sourceField: "filePath" },
];

// A theme's header and footer compile like a pageElement. No element may take
// a part's name, so the builder never shows two of one name.
const THEME_PARTS = ["header", "footer"];
const SCREENSHOT_TYPES = /\.(png|jpe?g|webp)$/i;

const themeParts = THEME_PARTS.filter((part) => manifest[part] !== undefined).map(
  (part) => ({ part, spec: { sourceField: "renderFile", part, pageCss: true } })
);

function assertThemeKeys() {
  for (const { part } of themeParts) {
    const declaration = manifest[part];
    if (declaration === null || typeof declaration !== "object" || Array.isArray(declaration)) {
      throw new Error(`"${part}" must be an object`);
    }
    for (const key of ["pageElements", "clientComponents"]) {
      if ((manifest[key] ?? []).some((entry) => entry?.name?.toLowerCase() === part)) {
        throw new Error(`${key}: the name "${part}" is taken by the theme ${part}`);
      }
    }
  }

  const { screenshot } = manifest;
  if (screenshot === undefined) return;
  if (typeof screenshot !== "string" || !SCREENSHOT_TYPES.test(screenshot)) {
    throw new Error(`screenshot must be a .png, .jpg or .webp path`);
  }
  if (!existsSync(path.join(srcDir, screenshot))) {
    throw new Error(`screenshot not found at ${path.join(srcDir, screenshot)}`);
  }
}

try {
  assertThemeKeys();
} catch (error) {
  console.error(`${pluginDir}: ${error.message}`);
  process.exit(1);
}

const colorFailures = colorsFailures(manifest.colors);
if (colorFailures.length > 0) {
  for (const failure of colorFailures) console.error(`${pluginDir}: ${failure}`);
  process.exit(1);
}

// A path stylesheet is copied as it is, with each .css file it imports.
// `files` is the compile's alone: what an author wrote there is dropped.
// Checked before anything is built, so a broken reference fails fast.
const stylesheetCopies = new Set();
let compiledStylesheets;
try {
  compiledStylesheets = manifest.stylesheets?.map((entry) => {
    if (entry === null || typeof entry !== "object") return entry;

    const out = { ...entry };
    delete out.files;
    if ((out.type !== "static" && out.type !== "conditional") || typeof out.url !== "string" || OUTSIDE_URL.test(out.url)) return out;

    const { css, files } = stylesheetFiles(srcDir, out);
    for (const file of css) stylesheetCopies.add(file);
    return files.length > 0 ? { ...out, files } : out;
  });
} catch (error) {
  console.error(`${pluginDir}: ${error.message}`);
  process.exit(1);
}

// A required path stylesheet is copied like a registry one. A non-string entry
// stays for registration to report.
function compiledRequiredStylesheet(element, url) {
  if (typeof url !== "string") return url;
  if (OUTSIDE_URL.test(url)) return { url };

  const { css, files } = stylesheetFiles(srcDir, { name: `${element.name}: ${url}`, url });
  for (const file of css) stylesheetCopies.add(file);
  return files.length > 0 ? { url, files } : { url };
}

function withCompiledRequiredStylesheets(element) {
  if (!Array.isArray(element?.requiredStylesheets)) return element;
  const requiredStylesheets = element.requiredStylesheets.map((url) => compiledRequiredStylesheet(element, url));
  return { ...element, requiredStylesheets };
}

try {
  if (Array.isArray(manifest.pageElements)) {
    manifest.pageElements = manifest.pageElements.map(withCompiledRequiredStylesheets);
  }
} catch (error) {
  console.error(`${pluginDir}: ${error.message}`);
  process.exit(1);
}

// A bad section is a warning, not a failure: the settings keep working.
const warnSection = (message) => console.warn(`${manifest.name}: ${message}`);
if (Array.isArray(manifest.pageElements)) {
  manifest.pageElements = manifest.pageElements.map((element) =>
    cleanSections(element, `element "${element?.name}"`, warnSection)
  );
}

// The client bundle a source file compiles to, relative to the addon folder:
// src/components/A.tsx -> components/A.mjs.
function clientFileOf(resolved) {
  return path
    .relative(srcDir, resolved)
    .split(path.sep)
    .join("/")
    .replace(/\.[tj]sx?$/, ".mjs");
}

// Absolute source path of every declared entry, so an import of one becomes a
// stub naming its bundle.
function buildDeclaredSources() {
  const sources = new Set();

  function walk(entries, spec) {
    for (const entry of entries ?? []) {
      const source = entry[spec.sourceField];
      if (typeof source === "string" && source !== "") {
        sources.add(path.resolve(srcDir, source));
      }
    }
  }

  for (const spec of compilableKeys) walk(manifest[spec.key], spec);
  for (const { part, spec } of themeParts) walk([manifest[part]], spec);
  return sources;
}

const declaredSources = buildDeclaredSources();

// Client components discovered by import rather than declared: a "use client"
// file inside src/ that no manifest names, imported by a serverOnly entry. Keyed
// by resolved path to its name, so the same file imported from three places is
// registered once.
const discoveredComponents = new Map();

// Derived from the filename, lowercased to match elementId(). Declaring the
// file explicitly in clientComponents overrides this.
function discoveredComponentName(resolved) {
  return path.basename(resolved).replace(/\.[tj]sx?$/, "").toLowerCase();
}

// Rewrites an import of a "use client" file into a ClientSlot stub.
//
// A plugin author writes a plain import and plain JSX; without this, esbuild
// inlines the child and strips its directive, so the boundary disappears and
// the child renders in the RSC graph with no hooks. Redirecting the *edge*
// keeps the child out of this bundle entirely -- it reaches the browser through
// its own bundle, and the parent renders a slot that names it.
//
// serverOnly builds only: those render in the RSC graph. Every other server
// build renders in the SSR graph, inside a client renderer, where the child is
// already in the right graph and bundling it directly is what should happen --
// as in the client build.
//
// outDir is the entry's output folder, relative to the addon folder: the stub
// names its child's bundle relative to itself, resolved against import.meta.url.
const clientBoundaryPlugin = (outDir) => ({
  name: "client-boundary",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^\.{1,2}\// }, (args) => {
      if (!args.importer) return undefined;

      const resolved = resolveSourceFile(
        path.resolve(path.dirname(args.importer), args.path)
      );
      if (!resolved) return undefined;

      // Only the plugin's own files. Host components (the admin table and its
      // "use client" siblings) are compiled into the app by Next and must be
      // bundled normally -- they are not plugin elements and have no bundle of
      // their own to load.
      if (!isInsideSrc(resolved)) return undefined;

      // A declared file has its own bundle, so an import of it must always
      // become a stub -- inlining would strip the boundary. Checked before the
      // directive: a pageElement is a client bundle whether or not its author
      // wrote "use client", and inlining one is the bug this prevents.
      if (declaredSources.has(resolved)) {
        return { path: resolved, namespace: "client-boundary" };
      }

      let source;
      try {
        source = readFileSync(resolved, "utf8");
      } catch {
        return undefined;
      }
      if (!startsWithDirective(source, "use client")) return undefined;

      // Undeclared but "use client", and imported by a server build: it needs a
      // bundle. Registered as a client component here rather than refused --
      // the directive plus the import already say what it is, and a third
      // declaration in the manifest would be pure ceremony. Keyed by path, so
      // importing it from several files registers it once.
      if (!discoveredComponents.has(resolved)) {
        discoveredComponents.set(resolved, discoveredComponentName(resolved));
      }

      return { path: resolved, namespace: "client-boundary" };
    });

    // The guard runs here, in the server bundle, because it has to see the props
    // BEFORE React serialises them: React drops a function prop silently, so by
    // the time the client element renders there is nothing left to detect.
    pluginBuild.onLoad({ filter: /.*/, namespace: "client-boundary" }, (args) => {
      const clientFile = clientFileOf(args.path);
      let relative = path.posix.relative(outDir, clientFile);
      if (!relative.startsWith(".")) relative = `./${relative}`;

      return {
        loader: "js",
        contents: `
          import { ClientSlot } from "nextpress/exports";
          var __file = new URL(${JSON.stringify(relative)}, import.meta.url).href;
          export default function __clientBoundary(props) {
            for (var key in props) {
              if (typeof props[key] === "function") {
                throw new Error(
                  'NextPress: prop "' + key + '" passed to client element ' +
                  ${JSON.stringify(clientFile)} + ' is a function. Props cross a server/client ' +
                  'boundary as data, so a function cannot be sent -- move the handler inside ' +
                  'the client element.'
                );
              }
            }
            return ClientSlot({ file: __file, props });
          }
        `,
        resolveDir: path.dirname(args.path),
      };
    });
  },
});

function isInsideSrc(file) {
  const relative = path.relative(path.resolve(srcDir), file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

// An import may omit the extension, so try each one the compiler accepts.
function resolveSourceFile(base) {
  if (existsSync(base) && !base.endsWith("/")) {
    return /\.[tj]sx?$/.test(base) ? base : undefined;
  }
  for (const extension of [".tsx", ".ts", ".jsx", ".js"]) {
    if (existsSync(base + extension)) return base + extension;
  }
  return undefined;
}

function startsWithDirective(source, directive) {
  return new RegExp(`^\\s*(["'])${directive}\\1`).test(source);
}

const SOURCE_FILE = /\.[tj]sx?$/;

function sourceFilesIn(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFilesIn(full));
    else if (SOURCE_FILE.test(entry.name)) files.push(full);
  }
  return files;
}

function isServerActionFile(file) {
  return startsWithDirective(readFileSync(file, "utf8"), "use server");
}

// No version and no random part, so an open tab keeps working after an update
// that leaves the file and the export as they were.
function serverActionId(relative, exportName) {
  return createHash("sha256").update(`${manifest.name}\0${relative}\0${exportName}`).digest("hex");
}

const FUNCTION_NODES = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

// Top-level bindings of a bundle: a function declaration, or the initialiser of a variable.
function topLevelBindings(program) {
  const bindings = new Map();
  for (const statement of program.body) {
    if (statement.type === "FunctionDeclaration") bindings.set(statement.id.name, statement);
    if (statement.type !== "VariableDeclaration") continue;
    for (const declarator of statement.declarations) {
      if (declarator.id.type === "Identifier") bindings.set(declarator.id.name, declarator.init);
    }
  }
  return bindings;
}

// A bundle exports through one `export { local as name }` list.
function exportedLocals(program) {
  const locals = new Map();
  for (const statement of program.body) {
    if (statement.type !== "ExportNamedDeclaration") continue;
    for (const specifier of statement.specifiers) {
      locals.set(specifier.exported.name, specifier.local.name);
    }
  }
  return locals;
}

// Follows aliases, as `var x_default = greet`.
function isFunctionBinding(name, bindings, visited = new Set()) {
  if (visited.has(name)) return false;
  visited.add(name);

  const node = bindings.get(name);
  if (!node) return false;
  if (FUNCTION_NODES.has(node.type)) return true;
  if (node.type === "Identifier") return isFunctionBinding(node.name, bindings, visited);
  return false;
}

function assertExportsAreFunctions(relative, exportNames, code) {
  const program = parseModule(code, { ecmaVersion: "latest", sourceType: "module" });
  const bindings = topLevelBindings(program);
  const locals = exportedLocals(program);

  for (const exportName of exportNames) {
    if (!isFunctionBinding(locals.get(exportName), bindings)) {
      throw new Error(`${relative}: export "${exportName}" of a "use server" file is not a function`);
    }
  }
}

function exportedNamesOf(statement) {
  if (statement.type === "ExportDefaultDeclaration") return ["default"];
  if (statement.type !== "ExportNamedDeclaration") return [];

  const { declaration } = statement;
  if (declaration?.type === "VariableDeclaration") {
    return declaration.declarations.flatMap((declarator) => (declarator.id.type === "Identifier" ? [declarator.id.name] : []));
  }
  if (declaration) return [declaration.id.name];
  return statement.specifiers.map((specifier) => specifier.exported.name ?? specifier.exported.value);
}

// The export names of a source file, read from its code after esbuild removes the types.
async function exportNamesOfFile(file) {
  const { code } = await transformCode(readFileSync(file, "utf8"), {
    loader: path.extname(file).slice(1),
    jsx: "automatic",
    format: "esm",
  });
  const program = parseModule(code, { ecmaVersion: "latest", sourceType: "module" });
  return program.body.flatMap(exportedNamesOf);
}

// A server action never renders a client component, so it needs only the names of the file.
// Each export is a stub that throws if code renders it. The component code stays out of the server action bundle.
const clientStubPlugin = {
  name: "client-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^\.{1,2}\// }, (args) => {
      if (!args.importer) return undefined;

      const resolved = resolveSourceFile(path.resolve(path.dirname(args.importer), args.path));
      if (!resolved || !isInsideSrc(resolved)) return undefined;
      if (!startsWithDirective(readFileSync(resolved, "utf8"), "use client")) return undefined;
      return { path: resolved, namespace: "client-stub" };
    });

    pluginBuild.onLoad({ filter: /.*/, namespace: "client-stub" }, async (args) => {
      const relative = toPosix(path.relative(srcDir, args.path));
      const names = await exportNamesOfFile(args.path);
      const message = `${relative} is a client component. A server action cannot render it.`;
      const exportList = names.map((name) => `__stub as ${JSON.stringify(name)}`).join(", ");
      const contents = `function __stub() { throw new Error(${JSON.stringify(message)}); }\nexport { ${exportList} };\n`;
      return { contents, loader: "js" };
    });
  },
};

// Compiles once to a server module, as a loadData source. The export names
// come from the metafile, and each export becomes one action.
async function compileServerActionFile(file) {
  const relative = path.relative(srcDir, file).split(path.sep).join("/");
  const serverModule = relative.replace(SOURCE_FILE, ".server.mjs");

  const result = await build({
    entryPoints: [file],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    external: EXTERNAL,
    plugins: [clientStubPlugin, bootstrappedGlobalsPlugin],
    banner: REQUIRE_SHIM,
    metafile: true,
    outfile: path.join(pluginDir, serverModule),
    write: false,
  });

  const entryOutput = Object.values(result.metafile.outputs).find((output) => output.entryPoint);
  const exportNames = entryOutput.exports;
  const code = result.outputFiles.find((output) => output.path.endsWith(".mjs")).text;
  assertExportsAreFunctions(relative, exportNames, code);

  mkdirSync(path.join(pluginDir, path.dirname(serverModule)), { recursive: true });
  writeFileSync(path.join(pluginDir, serverModule), code);
  console.log(`  server actions ${relative}: ${serverModule}`);

  const actions = exportNames.map((exportName) => ({
    exportName,
    id: serverActionId(relative, exportName),
    handler: `file:${serverModule};function:${exportName}`,
  }));
  return { file, actions };
}

// `caller` is the nextpress/exports function each action calls with its ID.
function serverActionStub(actions, caller) {
  const functions = actions.map(
    ({ id }, index) => `function action${index}(...args) { return ${caller}(${JSON.stringify(id)}, args); }`
  );
  const exportList = actions.map(({ exportName }, index) => `action${index} as ${exportName}`);

  return `import { ${caller} } from "nextpress/exports";
${functions.join("\n")}
export { ${exportList.join(", ")} };
`;
}

// Replaces an import of a "use server" file with a stub that calls each action by its ID,
// so the action source is in no bundle but its own. A browser or SSR stub calls
// callServerAction; a serverOnly stub calls callServerActionOnServer.
const serverActionStubPlugin = (actionsByFile, caller = "callServerAction") => ({
  name: "server-action-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^\.{1,2}\// }, (args) => {
      if (!args.importer) return undefined;

      const resolved = resolveSourceFile(path.resolve(path.dirname(args.importer), args.path));
      if (!resolved || !actionsByFile.has(resolved)) return undefined;
      return { path: resolved, namespace: "server-action-stub" };
    });

    pluginBuild.onLoad({ filter: /.*/, namespace: "server-action-stub" }, (args) => ({
      contents: serverActionStub(actionsByFile.get(args.path), caller),
      loader: "js",
      resolveDir: path.dirname(args.path),
    }));
  },
});

async function compileServerActionFiles() {
  const compiledFiles = [];
  const actionFiles = sourceFilesIn(srcDir).filter(isServerActionFile);
  for (const file of actionFiles) {
    const compiledFile = await compileServerActionFile(path.resolve(file));
    compiledFiles.push(compiledFile);
  }
  return compiledFiles;
}

// The compiled manifest keeps only the ID and the handler of each action.
function serverActionEntries(compiledFiles) {
  const actions = compiledFiles.flatMap((compiledFile) => compiledFile.actions);
  return actions.map(({ id, handler }) => ({ id, handler }));
}

// Compiles one referenced source file into the two flavours a plugin file needs:
//   client -- IIFE, self-registers into globalThis.__NEXTPRESS__, loaded by <script>
//   server -- ESM, imported by Node during SSR so the file has initial HTML
// Output mirrors the src/ tree into the plugin root: src/a/B.tsx -> a/B.mjs.
async function compileEntry(entryDecl, { sourceField, part, pageCss }) {
  const source = entryDecl[sourceField];
  // For messages only.
  const name = entryDecl.name ?? entryDecl.path ?? part ?? source;

  if (typeof source !== "string" || source === "") {
    throw new Error(`${name}: ${sourceField} is missing`);
  }

  const entry = path.join(srcDir, source);

  if (!existsSync(entry)) {
    throw new Error(`${name}: ${sourceField} not found at ${entry}`);
  }

  const relative = source.replace(/\.[tj]sx?$/, "");
  const clientRenderFile = `${relative}.mjs`;
  const serverRenderFile = `${relative}.server.mjs`;
  const stylesheetFile = `${relative}.css`;

  const outDir = path.join(pluginDir, path.dirname(relative));
  mkdirSync(outDir, { recursive: true });

  const globalVar = `__nextpress_${relative.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase()}__`;

  // The CSS of what the browser bundle renders. The client build inlines a
  // "use client" child, so the child's CSS is here too: a client-only render
  // (the builder canvas) has no ClientSlot to link the child's own stylesheet.
  let css;
  // The source files of the bundle, which Tailwind scans for classes.
  let bundledSources;

  // A server element never ships a browser bundle: it may be async and may read
  // the db, neither of which survives in a client build. It reaches the browser
  // only through the client children it names.
  if (!entryDecl.serverOnly) {
    const clientResult = await build({
      entryPoints: [entry],
      bundle: true,
      format: "iife",
      globalName: globalVar,
      jsx: "automatic",
      external: EXTERNAL,
      plugins: [
        serverActionStubPlugin(actionsByFile),
        hostActions(),
        browserNodeStubs(),
        clientExportsShimPlugin,
        cssModulesPlugin,
        bootstrappedGlobalsPlugin,
      ],
      // Browser-bound, so minify. The server builds stay readable for stack traces.
      minify: true,
      outdir: outDir,
      write: false,
      metafile: true,
    });

    const client = buildOutputs(clientResult);
    css = client.css;
    bundledSources = clientResult.metafile.inputs;

    // Registers under the URL the browser loaded it from, never a baked name.
    // The bundle code runs in the factory, which the host calls after it publishes React.
    const wrapped = `(() => {
const url = new URL(document.currentScript.src).pathname;
(globalThis.__NEXTPRESS__ || (globalThis.__NEXTPRESS__ = [])).push([url, () => {
${client.js}
return ${globalVar}.default;
}]);
})();
`;

    writeFileSync(path.join(pluginDir, clientRenderFile), wrapped);
  }

  const serverResult = await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    jsx: "automatic",
    external: EXTERNAL,
    plugins: [
      ...serverBuildBoundaries(entryDecl, clientRenderFile),
      adminExportsShimPlugin,
      hostActions(),
      browserNodeStubs(),
      cssModulesPlugin,
      bootstrappedGlobalsPlugin,
    ],
    outdir: outDir,
    write: false,
    metafile: true,
  });

  const server = buildOutputs(serverResult);
  writeFileSync(path.join(pluginDir, serverRenderFile), server.js);

  // A server-only entry has no client build. Its "use client" children are
  // stubs here, and each ClientSlot links the child's own stylesheet.
  if (entryDecl.serverOnly) {
    css = server.css;
    bundledSources = serverResult.metafile.inputs;
  }

  css = withRules(css, await tailwindRulesFor(bundledSources));

  const stylesheet = css === undefined ? undefined : stylesheetFile;
  if (stylesheet) {
    const { code } = transform({
      filename: stylesheet,
      code: Buffer.from(css),
      minify: true,
      ...(pageCss && { visitor: { Variable: withoutThemeFallback } }),
    });
    writeFileSync(path.join(pluginDir, stylesheet), code);
  }

  console.log(
    `  ${name}: ${entryDecl.serverOnly ? "" : `${clientRenderFile} + `}${serverRenderFile}${stylesheet ? ` + ${stylesheet}` : ""}`
  );

  // The source field is replaced by the compiled paths -- the compiled manifest
  // describes build output, so a consumer never looks in src/. A server-only
  // entry reports no clientRenderFile, so nothing tries to <script> a bundle
  // that was never emitted.
  const { [sourceField]: _source, ...rest } = entryDecl;
  const compiledEntry = entryDecl.serverOnly
    ? { ...rest, serverRenderFile }
    : { ...rest, clientRenderFile, serverRenderFile };
  return stylesheet ? { ...compiledEntry, stylesheet } : compiledEntry;
}

// The plugins that decide what a server build inlines. A serverOnly build renders in
// the RSC graph, so its "use client" children become slots and its actions run in place.
function serverBuildBoundaries(entryDecl, clientRenderFile) {
  if (!entryDecl.serverOnly) return [serverActionStubPlugin(actionsByFile)];
  return [
    serverActionStubPlugin(actionsByFile, "callServerActionOnServer"),
    clientBoundaryPlugin(path.posix.dirname(clientRenderFile)),
    hostClientReferences(),
  ];
}

async function compileAll(entries, spec) {
  const out = [];
  for (const entry of entries) out.push(await compileEntry(entry, spec));
  return out;
}

// Mirrors every uncompiled file in src/ into the plugin root: .sql files,
// meta/_journal.json, future assets. Excluding by extension rather than listing
// types means a new asset kind needs no edit here.
//
// Compilable extensions are skipped so unbundled source is never published;
// every manifest.json is skipped -- fragments are build input, and the root one
// would clobber the compiled manifest written at the end. CSS is compiled into
// each entry's stylesheet, and a copy of src/Box.css would overwrite Box.css.
const NEVER_COPIED = /\.([tj]sx?|css)$/;

function copyAssets(fromDir, toDir) {
  let entries;
  try {
    entries = readdirSync(fromDir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let copied = 0;
  for (const entry of entries) {
    const from = path.join(fromDir, entry.name);

    // A source folder with its own package.json holds its install here; it is bundled, never shipped.
    if (entry.isDirectory() && entry.name === "node_modules") continue;

    if (entry.isDirectory()) {
      copied += copyAssets(from, path.join(toDir, entry.name));
      continue;
    }
    if (NEVER_COPIED.test(entry.name)) continue;
    if (entry.name === "manifest.json") continue;

    mkdirSync(toDir, { recursive: true });
    copyFileSync(from, path.join(toDir, entry.name));
    copied += 1;
  }
  return copied;
}

// API handlers are compiled server-only. They import `db` through
// nextpress/exports, so a client flavour would ship database code to the
// browser -- the element fetches the URL instead. The declared
// "file:<path>;function:<export>" names the *compiled* path, so the source is
// derived by mapping .server.mjs back to a source extension.
async function compileApiRoutes(routes, kind = "api", field = "handler") {
  const built = new Set();

  for (const route of routes) {
    const declared = String(route[field] ?? "").trim();
    if (declared === "") continue;

    const match = /^file:([^;]+);function:(.+)$/.exec(declared);
    if (!match) {
      throw new Error(`${kind} handler "${route.path ?? route.name ?? declared}": must be "file:<path>;function:<export>"`);
    }

    const declaredFile = match[1].trim();
    // An apiRoute names the build output it will be imported as; a loadData
    // names its own source. Either reduces to the same base.
    const base = declaredFile
      .replace(/\.server\.mjs$/, "")
      .replace(/\.(ts|tsx|js|jsx)$/, "");
    if (built.has(base)) continue;

    const source = [".ts", ".tsx", ".js", ".jsx"]
      .map((extension) => `${base}${extension}`)
      .find((candidate) => existsSync(path.join(srcDir, candidate)));

    if (!source) {
      throw new Error(`${kind} handler "${route.path ?? route.name ?? declared}": no source for ${declaredFile}`);
    }

    const outFile = `${base}.server.mjs`;
    mkdirSync(path.join(pluginDir, path.dirname(outFile)), { recursive: true });

    const result = await build({
      entryPoints: [path.join(srcDir, source)],
      bundle: true,
      format: "esm",
      platform: "node",
      jsx: "automatic",
      external: EXTERNAL,
      plugins: [bootstrappedGlobalsPlugin],
      banner: REQUIRE_SHIM,
      write: false,
    });

    writeFileSync(path.join(pluginDir, outFile), result.outputFiles[0].text);
    console.log(`  ${kind} ${route.path ?? route.name ?? match[2]}: ${outFile}`);
    built.add(base);
  }

  return routes;
}

const present = compilableKeys.filter(({ key }) => Array.isArray(manifest[key]));
const total =
  present.reduce((sum, { key }) => sum + manifest[key].length, 0) + themeParts.length;

console.log(`compiling "${manifest.name}" (${total} file(s))`);

let serverActionFiles;
try {
  serverActionFiles = await compileServerActionFiles();
} catch (error) {
  console.error(`${pluginDir}: ${error.message}`);
  process.exit(1);
}

const actionsByFile = new Map(serverActionFiles.map(({ file, actions }) => [file, actions]));

const compiled = {};
if (serverActionFiles.length > 0) {
  compiled.serverActions = serverActionEntries(serverActionFiles);
}
for (const { key, ...spec } of present) {
  compiled[key] = await compileAll(manifest[key], spec);
}
for (const { part, spec } of themeParts) {
  compiled[part] = await compileEntry(manifest[part], spec);
}

// Client components found by import while the server builds ran. They are
// compiled after, not during: discovery is a side effect of resolving those
// builds, so the set is only complete once they finish.
//
// A discovered component may itself import another, so this drains until no new
// ones appear.
async function compileDiscoveredComponents() {
  const out = [];
  const done = new Set();

  while (discoveredComponents.size > done.size) {
    for (const [resolved, name] of [...discoveredComponents]) {
      if (done.has(resolved)) continue;
      done.add(resolved);

      const relative = path.relative(srcDir, resolved).split(path.sep).join("/");
      out.push(await compileEntry({ name, renderFile: relative }, { sourceField: "renderFile" }));
    }
  }

  if (out.length > 0) {
    console.log(`  discovered ${out.length} client component(s)`);
  }
  return out;
}

const discovered = await compileDiscoveredComponents();
if (discovered.length > 0) {
  compiled.clientComponents = [...(compiled.clientComponents ?? []), ...discovered];
}

// Points the compiled manifest at the mirrored copy. Same contract as
// filePath -> clientRenderFile: a consumer never resolves through src/.
function mirroredPath(declared) {
  const normalised = declared.split("\\").join("/");
  return normalised.startsWith("src/") ? normalised.slice(4) : normalised;
}

if (Array.isArray(manifest.apiRoutes) && manifest.apiRoutes.length > 0) {
  compiled.apiRoutes = await compileApiRoutes(manifest.apiRoutes);
}

// A loadData source is a server module like an action handler, so it compiles
// the same way. The declared .ts is rewritten to the built .server.mjs the
// runtime imports -- a consumer never resolves through src/.
const hasLoadData = (element) =>
  typeof element?.loadData === "string" && element.loadData !== "";

function withBuiltLoadData(element) {
  if (!hasLoadData(element)) return element;
  const match = /^file:([^;]+);function:(.+)$/.exec(element.loadData.trim());
  if (!match) return element;
  const base = match[1].trim().replace(/\.(ts|tsx|js|jsx)$/, "");
  return {
    ...element,
    loadData: `file:${base}.server.mjs;function:${match[2].trim()}`,
  };
}

const withLoadData = [
  ...(compiled.pageElements ?? manifest.pageElements ?? []),
  ...themeParts.map(({ part }) => compiled[part]),
].filter(hasLoadData);

if (withLoadData.length > 0) {
  await compileApiRoutes(withLoadData, "loadData", "loadData");

  if (compiled.pageElements) {
    compiled.pageElements = compiled.pageElements.map(withBuiltLoadData);
  }
  for (const { part } of themeParts) compiled[part] = withBuiltLoadData(compiled[part]);
}

const assetCount = copyAssets(srcDir, pluginDir);
if (assetCount > 0) console.log(`  copied ${assetCount} asset(s)`);

// A raw copy onto an element's compiled stylesheet would drop its bundled CSS.
const compiledCss = new Set(
  [
    ...compilableKeys.flatMap(({ key }) => compiled[key] ?? []),
    ...themeParts.map(({ part }) => compiled[part]),
  ]
    .map((entry) => entry?.stylesheet)
    .filter((stylesheet) => typeof stylesheet === "string")
);
for (const file of stylesheetCopies) {
  if (compiledCss.has(file)) {
    console.error(`${pluginDir}: "${file}" is a copied stylesheet and also the compiled stylesheet of an element -- rename one`);
    process.exit(1);
  }
}

for (const file of stylesheetCopies) {
  mkdirSync(path.dirname(path.join(pluginDir, file)), { recursive: true });
  copyFileSync(path.join(srcDir, file), path.join(pluginDir, file));
}
if (stylesheetCopies.size > 0) console.log(`  copied ${stylesheetCopies.size} stylesheet(s)`);
if (compiledStylesheets) compiled.stylesheets = compiledStylesheets;

const compiledManifest = { ...manifest, ...compiled };

if (typeof manifest.migrations === "string") {
  compiledManifest.migrations = mirroredPath(manifest.migrations);
  console.log(`  migrations: ${compiledManifest.migrations}`);
}
const compiledManifestPath = path.join(pluginDir, "manifest.json");

writeFileSync(
  compiledManifestPath,
  `${JSON.stringify(compiledManifest, null, 2)}\n`
);

console.log(`wrote ${compiledManifestPath}`);
