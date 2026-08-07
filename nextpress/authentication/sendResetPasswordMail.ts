import { CoreMails } from "NextPress/mail/coreMailTemplates";
import { nextpressMail } from "NextPress/mail/nextpressMail";
import { authConfig } from "./config";

// Not better-auth's own url: that one points into the catch-all route, which is
// not mounted. Never rejects: a failure is logged, so the caller answers the
// same for every email.
export async function sendResetPasswordMail(user: { email: string }, token: string): Promise<void> {
  try {
    const passwordLink = `${authConfig().baseUrl}/reset-password?token=${encodeURIComponent(token)}`;

    await nextpressMail({
      mailName: CoreMails.ResetPassword,
      to: user.email,
      params: { email: user.email, passwordLink },
    });
  } catch (error) {
    console.error("[nextpress] reset password mail failed", error);
  }
}
