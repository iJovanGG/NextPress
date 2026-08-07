import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { buildWorkers } from "../../../scripts/build-workers.mjs";

let outdir: string;

afterEach(() => {
  rmSync(outdir, { recursive: true, force: true });
});

it("bundles each worker to one module with its own code and no imports", async () => {
  outdir = mkdtempSync(path.join(tmpdir(), "workers-"));

  await buildWorkers(outdir);

  for (const file of ["optimise.js", "notify.js"]) {
    const source = readFileSync(path.join(outdir, file), "utf8");
    expect(source).toMatch(/export\s*\{/);
    expect(source).toContain("queue(");
    expect(source).not.toMatch(/^import\s/m);
  }
  // The policy the optimise worker checks against is bundled in.
  expect(readFileSync(path.join(outdir, "optimise.js"), "utf8")).toContain(
    "image/png"
  );
});
