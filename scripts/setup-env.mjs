// `npm run setup`: creates .env.local from .env.example and fills the empty secrets.
// A value that is already set is never changed, so it is safe to run again.

import fs from "node:fs";
import { randomBytes } from "node:crypto";

const ENV_FILE = ".env.local";
const EXAMPLE_FILE = ".env.example";
const SECRETS = ["BETTER_AUTH_SECRET", "NEXTPRESS_MEDIA_SECRET"];

function newSecret() {
  return randomBytes(32).toString("base64");
}

// Fills `NAME=` with a new secret, or adds the line when the file has none.
function fillSecret(text, name) {
  const emptyLine = new RegExp(`^${name}=[ \\t]*$`, "m");
  if (emptyLine.test(text)) {
    console.log(`[nextpress] generated ${name}`);
    return text.replace(emptyLine, `${name}=${newSecret()}`);
  }

  const anyLine = new RegExp(`^${name}=`, "m");
  if (anyLine.test(text)) return text;

  console.log(`[nextpress] generated ${name}`);
  const separator = text.endsWith("\n") ? "" : "\n";
  return `${text}${separator}${name}=${newSecret()}\n`;
}

if (!fs.existsSync(ENV_FILE)) {
  fs.copyFileSync(EXAMPLE_FILE, ENV_FILE);
  console.log(`[nextpress] created ${ENV_FILE} from ${EXAMPLE_FILE}`);
}

const original = fs.readFileSync(ENV_FILE, "utf8");
let updated = original;
for (const name of SECRETS) {
  updated = fillSecret(updated, name);
}

if (updated !== original) {
  fs.writeFileSync(ENV_FILE, updated);
}
