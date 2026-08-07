// `npm run dev`: the Next.js dev server, plus the local media worker process
// when R2_ENDPOINT points the app at a local store.

import { spawn } from "node:child_process";
import { buildGlobals } from "./build-globals.mjs";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local: the variables come from the shell.
}

// Compiled once at start: globals.css changes rarely, so no watcher.
await buildGlobals();

const children = [
  spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)],
    { stdio: "inherit" }
  ),
];

if (process.env.R2_ENDPOINT) {
  children.push(
    spawn(
      process.execPath,
      ["--import", "tsx", "scripts/dev-media-worker.mjs"],
      { stdio: "inherit" }
    )
  );
}

// One process ending ends the other, and Ctrl+C reaches both.
let code = 0;
function stopAll(exitCode) {
  code ||= exitCode ?? 0;
  for (const child of children) child.kill();
}

let running = children.length;
for (const child of children) {
  child.on("exit", (exitCode) => {
    stopAll(exitCode);
    running -= 1;
    if (running === 0) process.exit(code);
  });
}
process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
