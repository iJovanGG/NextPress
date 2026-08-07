import { afterEach, describe, expect, test, vi } from "vitest";
import { siteUrl } from "NextPress/head/siteUrl";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the site URL", () => {
  test("is DOMAIN_URL without a trailing slash", () => {
    vi.stubEnv("DOMAIN_URL", "https://acme.test//");

    expect(siteUrl()).toBe("https://acme.test");
  });

  test("is missing without DOMAIN_URL", () => {
    vi.stubEnv("DOMAIN_URL", "");

    expect(siteUrl()).toBeUndefined();
  });
});
