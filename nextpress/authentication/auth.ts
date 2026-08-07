import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "NextPress/db/client";
import * as schema from "NextPress/db/schema";
import { authConfig } from "./config";
import { sendResetPasswordMail } from "./sendResetPasswordMail";

// On globalThis because Next evaluates a module once per graph with no shared
// module cache -- same hazard and fix as db/client.ts.
declare global {
  var __NEXTPRESS_AUTH__: ReturnType<typeof create> | undefined;
}

function create() {
  const { secret, baseUrl } = authConfig();

  return betterAuth({
    secret,
    baseURL: baseUrl,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    user: {
      additionalFields: {
        // Keyed by the Drizzle schema key, not the column. input: false
        // because we write it, never better-auth.
        roleName: {
          type: "string",
          required: true,
          input: false,
          returned: true,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      // Not awaited: a send takes longer for a known email, and the wait would show
      // which emails have an account.
      sendResetPassword: async ({ user, token }) => {
        void sendResetPasswordMail(user, token);
      },
      // Not revokeSessionsOnPasswordReset: it leaves the session cache serving the
      // old session. Imported when called, because sessionCache imports this module.
      onPasswordReset: async ({ user }) => {
        const { invalidateUserSessions } = await import("./sessionCache");
        await invalidateUserSessions(user.id);
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      // `secure` would drop the cookie over http, and dev runs on
      // localhost:3000 without TLS.
      useSecureCookies: process.env.NODE_ENV === "production",
      database: {
        // user.role_name is ours and NOT NULL
        validateSchema: false,
      },
    },
    // Lets the endpoints set cookies through Next's cookie store when they are
    // called as functions rather than over HTTP.
    plugins: [nextCookies()],
  });
}

export const auth = (globalThis.__NEXTPRESS_AUTH__ ??= create());
