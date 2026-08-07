import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function headersFor(environment: string) {
  vi.stubEnv("NODE_ENV", environment);
  vi.resetModules();
  const { default: config } = await import("../../next.config");
  return config.headers?.();
}

test("in production the core stylesheets are cached for a year", async () => {
  const rules = await headersFor("production");

  expect(rules).toEqual([
    {
      source: "/nextpress/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
  ]);
});

test("in development they are not, so an edit shows at once", async () => {
  expect(await headersFor("development")).toEqual([]);
});
