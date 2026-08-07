#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const ADDON_ROOTS = [
  { dir: path.resolve(process.cwd(), "nextpress/plugins"), page: "/cpanel/plugins" },
  { dir: path.resolve(process.cwd(), "nextpress/themes"), page: "/cpanel/themes" },
];

const [, , command, target] = process.argv;

function usage() {
  console.error("Usage: nextpress <command>");
  console.error("  compile <addon>    compile a plugin or a theme");
  console.error("  create-user <email>  create a user and prompt for a password");
  console.error("  provision-media    set up the Cloudflare media workers and queues, and replace the worker code and secrets");
  process.exit(1);
}

if (command === "compile") {
  if (!target) usage();
  const found = ADDON_ROOTS.filter((root) => existsSync(path.join(root.dir, target)));
  if (found.length !== 1) {
    console.error(found.length === 0
      ? `[nextpress] no plugin or theme "${target}" in nextpress/plugins or nextpress/themes`
      : `[nextpress] "${target}" is both a plugin and a theme -- compile one with node scripts/compile-plugin.mjs <folder>`);
    process.exit(1);
  }
  const [root] = found;
  const result = spawnSync(
    process.execPath,
    [path.resolve("scripts/compile-plugin.mjs"), path.join(root.dir, target)],
    { stdio: "inherit" }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);

  // Registries live in the server process, which this CLI cannot reach.
  console.log(`compiled -- press Reload on ${root.page} to pick it up`);
} else if (command === "create-user") {
  if (!target) usage();
  // --env-file rather than dotenv-cli: this runs outside Next, which would
  // otherwise load .env.local itself, and spawning npx breaks on a Windows
  // path containing a space.
  const result = spawnSync(
    process.execPath,
    ["--env-file=.env.local", path.resolve("scripts/create-user.mjs"), target],
    { stdio: "inherit" }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
} else if (command === "provision-media") {
  // tsx runs the TypeScript provisioning code; --env-file for the same reason
  // as create-user.
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--env-file=.env.local",
      path.resolve("scripts/provision-media.mjs"),
    ],
    { stdio: "inherit" }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
} else {
  usage();
}
