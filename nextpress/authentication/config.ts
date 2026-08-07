// Auth secrets, read once and cached. Mirrors media/config.ts: no schema
// library, just a single actionable throw naming the file the values belong in.

export interface AuthConfig {
  secret: string;
  baseUrl: string;
}

let cached: AuthConfig | undefined;

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[nextpress] ${name} is not set -- see .env.example for the BETTER_AUTH_* block`
    );
  }
  return value;
}

export function authConfig(): AuthConfig {
  if (cached) return cached;

  cached = {
    secret: required("BETTER_AUTH_SECRET"),
    // Trailing slash stripped so `${baseUrl}/api/auth` cannot produce "//".
    baseUrl: required("DOMAIN_URL").replace(/\/+$/, ""),
  };

  return cached;
}
