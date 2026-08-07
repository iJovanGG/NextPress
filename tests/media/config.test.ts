import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadConfig() {
  vi.resetModules();
  return (await import("../../nextpress/media/config")).r2Config();
}

describe("r2Config endpoint", () => {
  beforeEach(() => {
    vi.stubEnv("R2_ACCOUNT_ID", "abc123");
    vi.stubEnv("R2_ACCESS_KEY_ID", "key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
    vi.stubEnv("R2_BUCKET", "media");
    vi.stubEnv("R2_PUBLIC_BASE_URL", "http://localhost:9000/media");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is built from the account id when R2_ENDPOINT is not set", async () => {
    vi.stubEnv("R2_ENDPOINT", "");

    const config = await loadConfig();

    expect(config.endpoint).toBe("https://abc123.r2.cloudflarestorage.com");
    expect(config.pathStyle).toBe(false);
  });

  it("is replaced by R2_ENDPOINT when it is set", async () => {
    vi.stubEnv("R2_ENDPOINT", "http://localhost:9000");

    const config = await loadConfig();

    expect(config.endpoint).toBe("http://localhost:9000");
    expect(config.pathStyle).toBe(true);
  });
});
