import { readFile } from "node:fs/promises";
import path from "node:path";
import { createCloudflareApi } from "./cloudflareApi";
import type { ProvisionOptions } from "./provisionMedia";

// Where `npm run build:workers` writes the bundles.
const BUNDLE_DIR = path.join("scripts", "workers", "build");

async function readBundleFromDisk(file: string): Promise<string> {
  try {
    return await readFile(path.join(process.cwd(), BUNDLE_DIR, file), "utf8");
  } catch {
    throw new Error(`${file} is not built -- run npm run build:workers`);
  }
}

export interface ProvisioningInput {
  fetch?: typeof fetch;
  readBundle?: (file: string) => Promise<string>;
}

// "off" is a choice of the operator; "problem" is a setting that is missing.
export type ProvisioningSetup =
  | { kind: "ready"; options: ProvisionOptions }
  | { kind: "off"; reason: string }
  | { kind: "problem"; reason: string };

// Off without CLOUDFLARE_API_TOKEN, and off with R2_ENDPOINT, which points the
// app at a local store that has no Cloudflare account behind it.
export function mediaProvisioningSetup(
  input: ProvisioningInput = {}
): ProvisioningSetup {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) return { kind: "off", reason: "CLOUDFLARE_API_TOKEN is not set" };
  if (process.env.R2_ENDPOINT) {
    return {
      kind: "off",
      reason: "R2_ENDPOINT is set, and a local store has no Cloudflare account",
    };
  }

  const accountId = process.env.R2_ACCOUNT_ID;
  const bucket = process.env.R2_BUCKET;
  const privateBucket = process.env.R2_PRIVATE_BUCKET;
  if (!accountId || !bucket || !privateBucket) {
    return {
      kind: "problem",
      reason: "R2_ACCOUNT_ID, R2_BUCKET and R2_PRIVATE_BUCKET must be set -- see .env.example",
    };
  }

  const domain = process.env.DOMAIN_URL?.replace(/\/+$/, "");

  return {
    kind: "ready",
    options: {
      api: createCloudflareApi({ token, accountId, fetch: input.fetch }),
      log: console,
      bucket,
      privateBucket,
      notifySecret: process.env.NEXTPRESS_MEDIA_SECRET || undefined,
      notifyEndpoint: domain ? `${domain}/api/media/result` : undefined,
      readBundle: input.readBundle ?? readBundleFromDisk,
    },
  };
}
