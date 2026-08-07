import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Bundles the two media workers to the JavaScript that the app uploads to
// Cloudflare. The output is gitignored build output: the app reads it at
// startup and never bundles at run time.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildWorkers(outdir = path.join(root, "scripts", "workers", "build")) {
  await build({
    entryPoints: [
      path.join(root, "scripts", "workers", "optimise.ts"),
      path.join(root, "scripts", "workers", "notify.ts"),
    ],
    outdir,
    bundle: true,
    format: "esm",
    // workerd, not Node: no Node built-ins are resolved unless a worker asks.
    platform: "neutral",
    conditions: ["workerd", "worker"],
    target: "es2022",
    logLevel: "warning",
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildWorkers();
}
