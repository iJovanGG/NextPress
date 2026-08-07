import { randomUUID } from "node:crypto";
import { vi } from "vitest";

declare global {
  var testClientIp: string | undefined;
}

// A DB test calls the form actions with no request. Each call is a new visitor, so no rate limit stops it.
// A test that checks the limit sets `globalThis.testClientIp` to act as one visitor.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "cf-connecting-ip": globalThis.testClientIp ?? randomUUID() }),
}));
