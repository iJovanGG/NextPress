import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import {
  writeFileSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  rmSync,
  existsSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bootstrappedGlobals } from "./lib/bootstrapped-globals.mjs";
import { hostActions } from "./lib/host-actions.mjs";
import { browserNodeStubs } from "./lib/browser-node-stubs.mjs";

// Builds nextpress/exports/ into dist/, the copy a plugin resolves through the
// `nextpress` self-link. Run by `prepare`, so `npm install` is the only step.
// dist/ is gitignored -- a committed copy could shadow the source.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const typesDir = path.join(dist, "types");

rmSync(dist, { recursive: true, force: true });
mkdirSync(path.join(dist, "exports"), { recursive: true });

// Keeps ClientSlot out of the root barrel as a real relative import. Inlining
// it would strip its "use client" directive, and a boundary that is not a
// module edge is not a boundary at all.
const clientSlotExternal = {
  name: "client-slot-external",
  setup(b) {
    b.onResolve({ filter: /slot\/ClientSlot$/ }, () => ({
      path: "./ClientSlot.mjs",
      external: true,
    }));
  },
};

// External so host and plugin share one drizzle instance -- a second copy
// carries its own symbol keys, which the query builder reads at runtime.
// The host owns these. A bundled second copy would have its own state.
const HOST_EXTERNAL = ["react", "react/*", "react-dom", "react-dom/*", "next", "next/*"];

const result = await build({
  entryPoints: [path.join(root, "nextpress/exports/index.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  // react external: a bundled second copy makes elements the host React
  // does not recognise, so a client reference stops being one. better-auth and
  // next likewise: a capability check reaches the session, and inlining that
  // chain put 1.9MB of the host's auth stack in every plugin bundle.
  external: [
    "drizzle-orm",
    "drizzle-orm/*",
    "postgres",
    "node:*",
    "better-auth",
    "better-auth/*",
    ...HOST_EXTERNAL,
  ],
  // Node resolves an external react to a copy that no renderer uses in an addon server render, so hooks crash.
  // These read the host instances from globalThis instead.
  plugins: [clientSlotExternal, bootstrappedGlobals(["react", "react/jsx-runtime", "react-dom"])],
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(path.join(dist, "exports/index.mjs"), result.outputFiles[0].text);

// The admin barrel ships React components, so react and next stay external --
// a plugin must render with the host's instances, not a second copy.
mkdirSync(path.join(dist, "exports/admin"), { recursive: true });

const adminResult = await build({
  entryPoints: [path.join(root, "nextpress/exports/admin/index.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  external: HOST_EXTERNAL,
  plugins: [hostActions(), browserNodeStubs(), bootstrappedGlobals()],
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(
  path.join(dist, "exports/admin/index.mjs"),
  adminResult.outputFiles[0].text
);

// The form barrel is built the same way, for the same reason.
mkdirSync(path.join(dist, "exports/form"), { recursive: true });

const formResult = await build({
  entryPoints: [path.join(root, "nextpress/exports/form/index.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  external: HOST_EXTERNAL,
  plugins: [hostActions(), browserNodeStubs(), bootstrappedGlobals()],
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(
  path.join(dist, "exports/form/index.mjs"),
  formResult.outputFiles[0].text
);

// The components barrel is built the same way, for the same reason.
mkdirSync(path.join(dist, "exports/components"), { recursive: true });

const componentsResult = await build({
  entryPoints: [path.join(root, "nextpress/exports/components/index.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  external: HOST_EXTERNAL,
  plugins: [hostActions(), browserNodeStubs(), bootstrappedGlobals()],
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(path.join(dist, "exports/components/index.mjs"), componentsResult.outputFiles[0].text);

// The input-controls barrel is built the same way, for the same reason.
mkdirSync(path.join(dist, "exports/input-controls"), { recursive: true });

const inputControlsResult = await build({
  entryPoints: [path.join(root, "nextpress/exports/input-controls/index.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  external: HOST_EXTERNAL,
  plugins: [hostActions(), browserNodeStubs(), bootstrappedGlobals()],
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(path.join(dist, "exports/input-controls/index.mjs"), inputControlsResult.outputFiles[0].text);

// ClientSlot is built as its own module and kept external in the root barrel
// above. Bundling it would inline the file and strip its "use client"
// directive -- a client boundary only exists where the bundler that compiles
// the app sees the directive at a module edge, so it has to stay a real import.
const slotResult = await build({
  entryPoints: [path.join(root, "nextpress/addon-runtime/slot/ClientSlot.tsx")],
  bundle: true,
  format: "esm",
  platform: "browser",
  external: HOST_EXTERNAL,
  plugins: [hostActions(), browserNodeStubs()],
  jsx: "automatic",
  tsconfig: path.join(root, "tsconfig.json"),
  write: false,
});

writeFileSync(path.join(dist, "exports/ClientSlot.mjs"), slotResult.outputFiles[0].text);

// Declarations, so a plugin gets a typed `db` rather than `any`.
// The compiler is invoked by path rather than through npx: npx resolution
// differs across shells on Windows, and this is run by `prepare`.
const tsc = spawnSync(
  process.execPath,
  [path.join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.exports.json"],
  { cwd: root, stdio: "inherit" }
);

if (tsc.status !== 0) {
  console.error("[nextpress] declaration build failed");
  process.exit(tsc.status ?? 1);
}

// tsc emits a .d.ts for every file under nextpress/. Only the ones the barrel
// actually reaches are public API, so the rest are deleted rather than shipped
// -- dist/ should not publish the runtime internals.
function typeDeps(entry) {
  const keep = new Set();
  const queue = [entry];

  while (queue.length > 0) {
    const file = queue.pop();
    if (keep.has(file) || !existsSync(file)) continue;
    keep.add(file);

    const source = readFileSync(file, "utf8");
    for (const [, specifier] of source.matchAll(/from\s+"([^"]+)"/g)) {
      if (!specifier.startsWith(".")) continue;
      // A specifier resolves either to a sibling .d.ts or to a directory
      // barrel; both forms appear in the emitted declarations.
      const base = path.resolve(path.dirname(file), specifier);
      queue.push(`${base}.d.ts`, path.join(base, "index.d.ts"));
    }
  }
  return keep;
}

// The alias only resolves inside this repo's tsconfig, so a consumer reading
// these declarations needs relative specifiers.
function derefAliases(file) {
  const relative = path
    .relative(path.dirname(file), typesDir)
    .split(path.sep)
    .join("/");
  const prefix = relative === "" ? "." : relative;

  writeFileSync(
    file,
    readFileSync(file, "utf8").replace(/"NextPress\//g, `"${prefix}/`)
  );
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const all = walk(typesDir).filter((file) => file.endsWith(".d.ts"));
for (const file of all) derefAliases(file);

// The barrels are roots: anything only the admin or form one reaches must survive the
// prune too.
const keep = new Set([
  ...typeDeps(path.join(typesDir, "exports/index.d.ts")),
  ...typeDeps(path.join(typesDir, "exports/admin/index.d.ts")),
  ...typeDeps(path.join(typesDir, "exports/form/index.d.ts")),
  ...typeDeps(path.join(typesDir, "exports/components/index.d.ts")),
  ...typeDeps(path.join(typesDir, "exports/input-controls/index.d.ts")),
]);
let pruned = 0;
for (const file of all) {
  if (keep.has(file)) continue;
  rmSync(file);
  pruned += 1;
}

console.log(
  `wrote dist/exports/index.mjs + ${keep.size} declaration(s) (pruned ${pruned})`
);
