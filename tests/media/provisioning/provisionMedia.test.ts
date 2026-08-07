import { describe, expect, it } from "vitest";
import { createCloudflareApi } from "../../../scripts/provision-media/cloudflareApi";
import { provisionMedia } from "../../../scripts/provision-media/provisionMedia";
import { createFakeCloudflare } from "./fakeCloudflare";

const TOKEN = "token-that-must-not-be-logged";
const SECRET = "media-secret-that-must-not-be-logged";
const ENDPOINT = "https://site.example/api/media/result";

function setup(
  options: {
    queuesPerPage?: number;
    notifySecret?: string | undefined;
    notifyEndpoint?: string | undefined;
  } = {}
) {
  const cloudflare = createFakeCloudflare({
    accountId: "acct",
    queuesPerPage: options.queuesPerPage,
  });
  const api = createCloudflareApi({
    token: TOKEN,
    accountId: "acct",
    fetch: cloudflare.fetch,
  });
  const logs: string[] = [];
  const log = {
    info: (line: string) => logs.push(line),
    error: (line: string) => logs.push(line),
  };
  const run = () =>
    provisionMedia({
      api,
      log,
      bucket: "media-bucket",
      privateBucket: "private-bucket",
      notifySecret: "notifySecret" in options ? options.notifySecret : SECRET,
      notifyEndpoint:
        "notifyEndpoint" in options ? options.notifyEndpoint : ENDPOINT,
      readBundle: async (file) => `// bundle of ${file}`,
    });
  return { cloudflare, api, log, logs, run };
}

const RULE = "/event_notifications/r2/media-bucket/configuration/queues/id-nextpress-uploads";
const PRIVATE_RULE =
  "/event_notifications/r2/private-bucket/configuration/queues/id-nextpress-uploads";

const READS = [
  "GET /queues",
  "GET /queues/id-nextpress-uploads/consumers",
  "GET /queues/id-nextpress-results/consumers",
  `GET ${RULE}`,
  `GET ${PRIVATE_RULE}`,
];

describe("provisionMedia on an empty account", () => {
  it("creates the queues, then the workers, the secrets and the consumers", async () => {
    const { cloudflare, run } = setup();

    await run();

    expect(cloudflare.calls).toEqual([
      "GET /queues",
      "POST /queues",
      "POST /queues",
      "POST /queues",
      "GET /queues/id-nextpress-uploads/consumers",
      "PUT /workers/scripts/nextpress-media-optimise",
      "POST /queues/id-nextpress-uploads/consumers",
      "GET /queues/id-nextpress-results/consumers",
      "PUT /workers/scripts/nextpress-media-notify",
      "PUT /workers/scripts/nextpress-media-notify/secrets",
      "PUT /workers/scripts/nextpress-media-notify/secrets",
      "POST /queues/id-nextpress-results/consumers",
      `GET ${RULE}`,
      `PUT ${RULE}`,
      `GET ${PRIVATE_RULE}`,
      `PUT ${PRIVATE_RULE}`,
    ]);
  });

  it("logs each part", async () => {
    const { logs, run } = setup();

    await run();

    expect(logs).toHaveLength(10);
    const secrets = logs.filter((line) => line.includes("secrets"));
    expect(secrets).toHaveLength(1);
    for (const line of logs.filter((line) => !secrets.includes(line))) {
      expect(line).toContain("created");
    }
  });

  it("uploads the optimise worker with its bindings", async () => {
    const { cloudflare, run } = setup();

    await run();

    const script = cloudflare.scripts.get("nextpress-media-optimise")!;
    expect(script.metadata).toMatchObject({
      main_module: "optimise.js",
      compatibility_date: "2026-09-01",
      compatibility_flags: ["nodejs_compat"],
    });
    expect(script.metadata.bindings).toEqual([
      { type: "r2_bucket", name: "MEDIA_BUCKET", bucket_name: "media-bucket" },
      { type: "r2_bucket", name: "PRIVATE_BUCKET", bucket_name: "private-bucket" },
      { type: "plain_text", name: "PRIVATE_BUCKET_NAME", text: "private-bucket" },
      { type: "images", name: "IMAGES" },
      { type: "queue", name: "RESULTS", queue_name: "nextpress-results" },
    ]);
    expect(script.parts.get("optimise.js")).toEqual({
      type: "application/javascript+module",
      text: "// bundle of optimise.js",
    });
  });

  it("uploads the notify worker with no bucket binding", async () => {
    const { cloudflare, run } = setup();

    await run();

    const script = cloudflare.scripts.get("nextpress-media-notify")!;
    expect(script.metadata).toMatchObject({ main_module: "notify.js" });
    expect(script.metadata.bindings ?? []).toEqual([]);
  });

  it("sets the notify secrets from the app settings", async () => {
    const { cloudflare, run } = setup();

    await run();

    expect(cloudflare.secrets.get("nextpress-media-notify")).toEqual(
      new Map([
        ["NOTIFY_SECRET", SECRET],
        ["NOTIFY_ENDPOINT", ENDPOINT],
      ])
    );
  });

  it("attaches the consumers with the retry settings", async () => {
    const { cloudflare, run } = setup();

    await run();

    expect(cloudflare.consumers.get("id-nextpress-uploads")).toEqual([
      {
        type: "worker",
        script_name: "nextpress-media-optimise",
        dead_letter_queue: "nextpress-dead",
        settings: { batch_size: 10, max_wait_time_ms: 0, max_retries: 3 },
      },
    ]);
    expect(cloudflare.consumers.get("id-nextpress-results")).toEqual([
      {
        type: "worker",
        script_name: "nextpress-media-notify",
        dead_letter_queue: "nextpress-dead",
        settings: { batch_size: 10, max_wait_time_ms: 0, max_retries: 5 },
      },
    ]);
  });
});

describe("provisionMedia on a complete account", () => {
  it("only reads", async () => {
    const { cloudflare, logs, run } = setup();
    await run();
    cloudflare.calls.length = 0;
    logs.length = 0;

    await run();

    expect(cloudflare.calls).toEqual(READS);
    expect(logs).toHaveLength(9);
    for (const line of logs) expect(line).toContain("found");
  });
});

describe("provisionMedia on a partial account", () => {
  it("creates only the queue that is missing", async () => {
    const { cloudflare, run } = setup();
    await run();
    cloudflare.queues.delete("nextpress-dead");
    cloudflare.calls.length = 0;

    await run();

    expect(cloudflare.calls.slice(0, 2)).toEqual([
      "GET /queues",
      "POST /queues",
    ]);
    expect(cloudflare.calls).toHaveLength(6);
  });

  it("builds the rest when only the queues exist", async () => {
    const { cloudflare, run } = setup();
    for (const name of [
      "nextpress-uploads",
      "nextpress-results",
      "nextpress-dead",
    ]) {
      cloudflare.queues.set(name, `id-${name}`);
    }

    await run();

    expect(cloudflare.calls.filter((call) => call.startsWith("POST"))).toEqual([
      "POST /queues/id-nextpress-uploads/consumers",
      "POST /queues/id-nextpress-results/consumers",
    ]);
    expect(cloudflare.rules.size).toBe(2);
    expect(cloudflare.scripts.size).toBe(2);
    expect(cloudflare.secrets.get("nextpress-media-notify")?.size).toBe(2);
  });

  it("does not replace a worker that has its consumer", async () => {
    const { cloudflare, run } = setup();
    await run();
    cloudflare.calls.length = 0;

    await run();

    expect(cloudflare.calls.some((call) => call.startsWith("PUT"))).toBe(false);
  });

  it("finds a queue on a later page of the list", async () => {
    const { cloudflare, run } = setup({ queuesPerPage: 1 });
    cloudflare.queues.set("other-1", "a");
    cloudflare.queues.set("other-2", "b");
    for (const name of [
      "nextpress-uploads",
      "nextpress-results",
      "nextpress-dead",
    ]) {
      cloudflare.queues.set(name, `id-${name}`);
    }

    await run();

    expect(
      cloudflare.calls.filter((call) => call === "POST /queues")
    ).toEqual([]);
  });
});

describe("provisionMedia event rule", () => {
  it("adds one rule for the three write actions", async () => {
    const { cloudflare, run } = setup();

    await run();

    expect(
      cloudflare.rules.get("media-bucket/id-nextpress-uploads")
    ).toEqual([["PutObject", "CopyObject", "CompleteMultipartUpload"]]);
  });

  it("adds the same rule to the private bucket", async () => {
    const { cloudflare, run } = setup();

    await run();

    expect(
      cloudflare.rules.get("private-bucket/id-nextpress-uploads")
    ).toEqual([["PutObject", "CopyObject", "CompleteMultipartUpload"]]);
  });

  it("makes no write when a rule with PutObject exists", async () => {
    const { cloudflare, logs, run } = setup();
    await run();
    cloudflare.calls.length = 0;
    logs.length = 0;

    await run();

    expect(cloudflare.calls).toContain(`GET ${RULE}`);
    expect(cloudflare.calls.some((call) => call.startsWith("PUT"))).toBe(false);
    expect(logs.at(-1)).toContain("event rule");
    expect(logs.at(-1)).toContain("found");
  });

  it("adds the rule when the bucket has only other rules", async () => {
    const { cloudflare, run } = setup();
    await run();
    cloudflare.rules.set("media-bucket/id-nextpress-uploads", [["DeleteObject"]]);

    await run();

    expect(cloudflare.rules.get("media-bucket/id-nextpress-uploads")).toEqual([
      ["DeleteObject"],
      ["PutObject", "CopyObject", "CompleteMultipartUpload"],
    ]);
  });

  it("treats a 404 with code 11015 as no rule, not as a failure", async () => {
    const { logs, run } = setup();

    await run();

    expect(logs.some((line) => line.includes("failed"))).toBe(false);
    expect(logs.at(-1)).toContain("created");
  });

  it("logs a failed rule write", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn(`PUT ${RULE}`, "no permission");

    await expect(run()).resolves.toBe(false);

    expect(logs.at(-1)).toContain("failed");
    expect(logs.at(-1)).toContain("event rule");
    expect(logs.at(-1)).toContain("no permission");
  });

  it("names the private bucket when its rule write fails", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn(`PUT ${PRIVATE_RULE}`, "no permission");

    await expect(run()).resolves.toBe(false);

    expect(logs.at(-1)).toContain("event rule of bucket private-bucket failed");
    expect(logs.at(-1)).toContain("no permission");
  });

  it("makes no rule call when an earlier step failed", async () => {
    const { cloudflare, run } = setup();
    cloudflare.failOn("PUT /workers/scripts/nextpress-media-notify", "bad");

    await run();

    expect(cloudflare.calls.some((call) => call.includes("event_notifications"))).toBe(
      false
    );
  });
});

describe("provisionMedia failures", () => {
  it("logs a failed call with the step and the error, and does not throw", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn("GET /queues", "Authentication error");

    await expect(run()).resolves.toBe(false);

    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("failed");
    expect(logs[0]).toContain("queues");
    expect(logs[0]).toContain("Authentication error");
  });

  it("stops at the first failed queue", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn("POST /queues", "limit reached");

    await run();

    // The second read looks for a queue that another instance made.
    expect(cloudflare.calls).toEqual([
      "GET /queues",
      "POST /queues",
      "GET /queues",
    ]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("failed");
  });

  it("treats a queue made by another instance as found", async () => {
    const { cloudflare, logs } = setup();
    for (const name of ["nextpress-results", "nextpress-dead"]) {
      cloudflare.queues.set(name, `id-${name}`);
    }
    // The first list misses the uploads queue; the create then finds it taken.
    const real = cloudflare.fetch;
    let raced = false;
    const api = createCloudflareApi({
      token: TOKEN,
      accountId: "acct",
      fetch: async (input, init) => {
        if (!raced && (init?.method ?? "GET") === "GET") {
          raced = true;
          cloudflare.queues.set("nextpress-uploads", "id-nextpress-uploads");
        }
        return real(input, init);
      },
    });
    const log = { info: (l: string) => logs.push(l), error: (l: string) => logs.push(l) };

    await provisionMedia({
      api,
      log,
      bucket: "b",
      privateBucket: "pb",
      notifySecret: SECRET,
      notifyEndpoint: ENDPOINT,
      readBundle: async () => "",
    });

    expect(logs.some((line) => line.includes("failed"))).toBe(false);
  });

  it("does not attach a consumer when the worker upload fails", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn("PUT /workers/scripts/nextpress-media-optimise", "bad binding");

    await run();

    expect(cloudflare.consumers.size).toBe(0);
    expect(cloudflare.calls.at(-1)).toBe(
      "PUT /workers/scripts/nextpress-media-optimise"
    );
    expect(logs.at(-1)).toContain("failed");
    expect(logs.at(-1)).toContain("nextpress-media-optimise");
    expect(logs.at(-1)).toContain("bad binding");
  });

  it("uploads no notify worker when a notify secret is not set", async () => {
    const { cloudflare, logs, run } = setup({ notifySecret: undefined });

    await run();

    expect(cloudflare.scripts.has("nextpress-media-notify")).toBe(false);
    expect(logs.at(-1)).toContain("failed");
    expect(logs.at(-1)).toContain("NEXTPRESS_MEDIA_SECRET");
  });

  it("uploads no notify worker when the app address is not set", async () => {
    const { cloudflare, logs, run } = setup({ notifyEndpoint: undefined });

    await run();

    expect(cloudflare.scripts.has("nextpress-media-notify")).toBe(false);
    expect(logs.at(-1)).toContain("DOMAIN_URL");
  });

  it("retries a worker whose consumer is missing at the next start", async () => {
    const { cloudflare, run } = setup();
    cloudflare.failOn("POST /queues/id-nextpress-results/consumers", "down");
    await run();

    await run();

    expect(cloudflare.consumers.get("id-nextpress-results")).toHaveLength(1);
  });
});

describe("provisionMedia logs", () => {
  it("never hold the token, a secret value, or the upload metadata", async () => {
    const { cloudflare, logs, run } = setup();
    cloudflare.failOn("POST /queues", `rejected ${TOKEN}`);
    await run();
    const other = setup();
    other.cloudflare.failOn(
      "PUT /workers/scripts/nextpress-media-notify/secrets",
      `rejected ${SECRET}`
    );
    await other.run();

    const all = [...logs, ...other.logs].join("\n");
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain(ENDPOINT);
    expect(all).not.toContain("compatibility_date");
  });
});
