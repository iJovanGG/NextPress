import nodemailer, { type Transporter } from "nodemailer";
import { smtpConfig } from "./config";

// One transporter per send, so a timed-out send can close its own socket. Not
// pooled, so nodemailer opens a connection per mail either way.
export function createMailTransport(timeoutMs: number): Transporter {
  const config = smtpConfig();

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  });
}
