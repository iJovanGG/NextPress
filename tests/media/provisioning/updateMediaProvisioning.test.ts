import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateMediaProvisioning } from "../../../scripts/provision-media/updateMediaProvisioning";
import { createFakeCloudflare } from "./fakeCloudflare";

const TOKEN = "token-that-must-not-be-printed";
const SECRET = "secret-that-must-not-be-printed";

let output: string[];

beforeEach(() => {
  vi.stubEnv("CLOUDFLARE_API_TOKEN", TOKEN);
  vi.stubEnv("R2_ENDPOINT", "");
  vi.stubEnv("R2_ACCOUNT_ID", "acct");
  vi.stubEnv("R2_BUCKET", "media");
  vi.stubEnv("R2_PRIVATE_BUCKET", "private");
  vi.stubEnv("NEXTPRESS_MEDIA_SECRET", SECRET);
  vi.stubEnv("DOMAIN_URL", "https://site.example");
  output = [];
  vi.spyOn(console, "log").mockImplementation((line) => void output.push(line));
  vi.spyOn(console, "info").mockImplementation((line) => void output.push(line));
  vi.spyOn(console, "error").mockImplementation((line) => void output.push(line));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function source(version: string) {
  return async (file: string) => `// ${file} ${version}`;
}

describe("updateMediaProvisioning", () => {
  it("uploads both workers again and sets the secrets again on a complete account", async () => {
    const cloudflare = createFakeCloudflare({ accountId: "acct" });
    await updateMediaProvisioning({ fetch: cloudflare.fetch, readBundle: source("v1") });
    cloudflare.calls.length = 0;
    vi.stubEnv("NEXTPRESS_MEDIA_SECRET", "a-new-secret");

    const code = await updateMediaProvisioning({
      fetch: cloudflare.fetch,
      readBundle: source("v2"),
    });

    expect(code).toBe(0);
    expect(
      cloudflare.calls.filter((call) => call.startsWith("PUT /workers"))
    ).toEqual([
      "PUT /workers/scripts/nextpress-media-optimise",
      "PUT /workers/scripts/nextpress-media-notify",
      "PUT /workers/scripts/nextpress-media-notify/secrets",
      "PUT /workers/scripts/nextpress-media-notify/secrets",
    ]);
    expect(
      cloudflare.scripts.get("nextpress-media-optimise")!.parts.get("optimise.js")!
        .text
    ).toBe("// optimise.js v2");
    expect(
      cloudflare.secrets.get("nextpress-media-notify")!.get("NOTIFY_SECRET")
    ).toBe("a-new-secret");
  });

  it("does not attach a second consumer", async () => {
    const cloudflare = createFakeCloudflare({ accountId: "acct" });
    await updateMediaProvisioning({ fetch: cloudflare.fetch, readBundle: source("v1") });

    await updateMediaProvisioning({ fetch: cloudflare.fetch, readBundle: source("v2") });

    expect(cloudflare.consumers.get("id-nextpress-uploads")).toHaveLength(1);
    expect(cloudflare.consumers.get("id-nextpress-results")).toHaveLength(1);
  });

  it("builds an empty account like a start does", async () => {
    const cloudflare = createFakeCloudflare({ accountId: "acct" });

    const code = await updateMediaProvisioning({
      fetch: cloudflare.fetch,
      readBundle: source("v1"),
    });

    expect(code).toBe(0);
    expect(cloudflare.queues.size).toBe(3);
    expect(cloudflare.rules.size).toBe(2);
    expect(cloudflare.consumers.size).toBe(2);
  });

  it("prints the whole Cloudflare error and gives exit code 1 when a step fails", async () => {
    const cloudflare = createFakeCloudflare({ accountId: "acct" });
    cloudflare.failOn(
      "PUT /workers/scripts/nextpress-media-optimise",
      "binding IMAGES is not allowed on this account, code 10021 -- a long reason that goes past two hundred characters ".repeat(3)
    );

    const code = await updateMediaProvisioning({
      fetch: cloudflare.fetch,
      readBundle: source("v1"),
    });

    expect(code).toBe(1);
    const printed = output.join("\n");
    expect(printed).toContain("failed");
    expect(printed).toContain("nextpress-media-optimise");
    expect(printed).toContain("binding IMAGES is not allowed");
    expect(printed.match(/a long reason/g)).toHaveLength(3);
  });

  it("never prints the token or a secret value", async () => {
    const cloudflare = createFakeCloudflare({ accountId: "acct" });
    cloudflare.failOn(
      "PUT /workers/scripts/nextpress-media-notify/secrets",
      `rejected ${SECRET} for ${TOKEN}`
    );

    const code = await updateMediaProvisioning({
      fetch: cloudflare.fetch,
      readBundle: source("v1"),
    });

    expect(code).toBe(1);
    expect(output.join("\n")).not.toContain(SECRET);
    expect(output.join("\n")).not.toContain(TOKEN);
  });

  it("gives exit code 1 and says why when the token is not set", async () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
    const cloudflare = createFakeCloudflare({ accountId: "acct" });

    const code = await updateMediaProvisioning({ fetch: cloudflare.fetch });

    expect(code).toBe(1);
    expect(cloudflare.calls).toEqual([]);
    expect(output.join("\n")).toContain("CLOUDFLARE_API_TOKEN");
  });

  it("gives exit code 1 and says why when R2_ENDPOINT is set", async () => {
    vi.stubEnv("R2_ENDPOINT", "http://localhost:9000");
    const cloudflare = createFakeCloudflare({ accountId: "acct" });

    const code = await updateMediaProvisioning({ fetch: cloudflare.fetch });

    expect(code).toBe(1);
    expect(cloudflare.calls).toEqual([]);
    expect(output.join("\n")).toContain("R2_ENDPOINT");
  });
});
