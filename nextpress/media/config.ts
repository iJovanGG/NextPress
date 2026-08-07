// R2 credentials, read once and cached. Mirrors db/client.ts: no schema library,
// just a single actionable throw naming the file the values belong in.

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
  endpoint: string;
  // True for a local store such as MinIO, which has no bucket subdomains.
  pathStyle: boolean;
}

let cached: R2Config | undefined;

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[nextpress] ${name} is not set -- see .env.example for the R2_* block`
    );
  }
  return value;
}

export function r2Config(): R2Config {
  if (cached) return cached;

  const accountId = required("R2_ACCOUNT_ID");
  const localEndpoint = process.env.R2_ENDPOINT || undefined;

  cached = {
    accountId,
    accessKeyId: required("R2_ACCESS_KEY_ID"),
    secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    bucket: required("R2_BUCKET"),
    // Trailing slash stripped so `${publicBaseUrl}/${key}` cannot produce "//".
    publicBaseUrl: required("R2_PUBLIC_BASE_URL").replace(/\/+$/, ""),
    // Built from the account id, never pasted: the S3 API URL shown in the
    // Cloudflare dashboard includes the bucket, and the SDK appends that itself.
    endpoint: localEndpoint ?? `https://${accountId}.r2.cloudflarestorage.com`,
    pathStyle: localEndpoint !== undefined,
  };

  return cached;
}

// The private bucket (addon zips, private form uploads): same account and keys, no public URL.
export function privateBucket(): string {
  return required("R2_PRIVATE_BUCKET");
}

// The object's public URL. Derived, never stored -- moving to a custom domain
// is then an env change rather than a data migration.
export function publicUrl(key: string): string {
  return `${r2Config().publicBaseUrl}/${key}`;
}
