import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";
import { hostActionsSource, isHostActionFile } from "./host-actions.mjs";

// From this file, so an addon at any depth gets the right root. The NextPress/* alias needs it.
const repoRoot = path.resolve(import.meta.dirname, "../..");

// Each `nextpress/exports/*` barrel resolves to its source, as in the addon build. Exact matches only:
// a plain "nextpress/exports" alias would also catch "nextpress/exports/form".
function exportBarrelAliases() {
  const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  return Object.keys(packageJson.exports).map((subpath) => ({
    find: new RegExp(`^nextpress/${subpath.slice(2)}$`),
    replacement: path.join(repoRoot, "nextpress", subpath.slice(2), "index.ts"),
  }));
}

// A host server action file imports the database. As in the addon build, it becomes calls to the host's actions.
function hostActionsPlugin() {
  const prefix = "\0host-actions:";
  return {
    name: "host-actions",
    enforce: "pre",
    resolveId(specifier) {
      return isHostActionFile(specifier) ? prefix + specifier : undefined;
    },
    load(id) {
      return id.startsWith(prefix) ? hostActionsSource(id.slice(prefix.length)) : undefined;
    },
  };
}

// The vitest config of an addon's own test run. `test` goes over the defaults; its paths are from the repo root.
export function addonTestConfig(name, test = {}) {
  return defineConfig({
    root: repoRoot,
    plugins: [hostActionsPlugin()],
    resolve: { tsconfigPaths: true, alias: exportBarrelAliases() },
    test: {
      name,
      environment: "node",
      include: [`nextpress/plugins/${name}/src/tests/**/*.test.{ts,tsx}`],
      ...test,
    },
  });
}
