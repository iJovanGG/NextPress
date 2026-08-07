// SMTP credentials, read once and cached. Mirrors authentication/config.ts.
// Read on the first send, not at boot, so an install without mail still starts.

export interface SmtpConfig {
  host: string;
  port: number;
  // TLS from the first byte (port 465). Otherwise STARTTLS when offered.
  secure: boolean;
  user: string;
  password: string;
}

let cached: SmtpConfig | undefined;

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[nextpress] ${name} is not set -- see .env.example for the SMTP_* block`
    );
  }
  return value;
}

export function smtpConfig(): SmtpConfig {
  if (cached) return cached;

  const port = Number(required("SMTP_PORT"));
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("[nextpress] SMTP_PORT must be a port number");
  }

  cached = {
    host: required("SMTP_HOST"),
    port,
    secure: process.env.SMTP_SECURE === "1",
    user: required("SMTP_USER"),
    password: required("SMTP_PASSWORD"),
  };

  return cached;
}
