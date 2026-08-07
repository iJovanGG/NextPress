import type { Attachment, SentMessageInfo } from "nodemailer";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { getMailTemplate } from "./mailCache";
import { renderMail } from "./renderMail";
import { createMailTransport } from "./transport";

export type MailAttachment = Attachment;

export interface NextpressMailInput {
  mailName: string;
  to: string | string[];
  // One string per field the mail declares, keyed by field name.
  params?: Record<string, string>;
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
  attachments?: MailAttachment[];
}

const DEFAULT_TIMEOUT_MS = 30_000;

// Throws when the mail is unknown, the sender option is empty, a param is
// missing or undeclared, the SMTP env is incomplete, or the send fails.
export async function nextpressMail(
  input: NextpressMailInput,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<SentMessageInfo> {
  const template = await getMailTemplate(input.mailName);
  if (!template) throw new Error(`Unknown mail "${input.mailName}"`);

  const from = await getSiteOption<string>(SiteOptionKeys.MailFrom, "");
  if (from.trim() === "") throw new Error("Mail sender is not set");

  const rendered = renderMail(template, input.params ?? {});
  const transport = createMailTransport(timeoutMs);

  let timer: ReturnType<typeof setTimeout> | undefined;
  // Closing the transporter cuts the socket, so a send that loses the race
  // cannot still deliver later.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      transport.close();
      reject(new Error(`Mail send timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      transport.sendMail({
        from,
        to: input.to,
        cc: input.cc,
        bcc: input.bcc,
        replyTo: input.replyTo,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text.trim() === "" ? undefined : rendered.text,
        attachments: input.attachments,
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
    transport.close();
  }
}
