import { createRequire } from "node:module";

// The export lines of the stub module that replaces a host package in an addon bundle.
// esbuild needs the export names at build time, before any host code runs, so the names
// come from the installed package: the one the host runs.
// Each line reads the host's copy when it is used, never when the bundle loads.

const require = createRequire(import.meta.url);

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

// A name that is no import: the default has its own export, and a name with "__" is internal.
function isPublicName(name) {
  return IDENTIFIER.test(name) && name !== "default" && !name.startsWith("__");
}

// A class has methods on its prototype. A forwarding function would lose them, so a class gets no stub.
function isClass(value) {
  return typeof value === "function" && value.prototype !== undefined && Object.getOwnPropertyNames(value.prototype).length > 1;
}

// `Symbol.for` gives the same symbol in the bundle and in the host.
function sharedSymbolKey(value) {
  return typeof value === "symbol" ? Symbol.keyFor(value) : undefined;
}

function isPlain(value) {
  return ["string", "number", "boolean"].includes(typeof value);
}

function plainValueCode(value) {
  const key = sharedSymbolKey(value);
  if (key !== undefined) return `Symbol.for(${JSON.stringify(key)})`;
  if (isPlain(value)) return JSON.stringify(value);
  return undefined;
}

function forwardingFunction(name, value) {
  if (typeof value !== "function" || isClass(value)) return undefined;
  return `export function ${name}() { return __resolve().${name}.apply(this, arguments); }`;
}

function constantValue(name, value) {
  const code = plainValueCode(value);
  return code === undefined ? undefined : `export const ${name} = ${code};`;
}

// An object of functions and plain values, such as Children. A context or an object with objects inside has an identity that a copy loses.
function plainObject(name, value) {
  if (typeof value !== "object" || value === null) return undefined;

  const members = [];
  for (const [key, member] of Object.entries(value)) {
    if (!IDENTIFIER.test(key)) return undefined;
    const code = typeof member === "function" ? `function() { return __resolve().${name}.${key}.apply(this, arguments); }` : plainValueCode(member);
    if (code === undefined) return undefined;
    members.push(`${key}: ${code}`);
  }
  return `export const ${name} = { ${members.join(", ")} };`;
}

const STUB_WRITERS = [forwardingFunction, constantValue, plainObject];

function stubOf(name, value) {
  for (const write of STUB_WRITERS) {
    const code = write(name, value);
    if (code !== undefined) return code;
  }
  return undefined;
}

// Lines for every public export of the package. A name with no stub is left out, so an import of it fails the build.
export function stubExports(specifier) {
  const installed = require(specifier);
  const lines = [];
  for (const [name, value] of Object.entries(installed)) {
    if (!isPublicName(name)) continue;
    const code = stubOf(name, value);
    if (code !== undefined) lines.push(code);
  }
  return lines;
}
