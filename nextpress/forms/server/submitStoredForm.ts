import { isRecord } from "NextPress/helpers/isRecord";
import { db } from "NextPress/db/client";
import type { StoredForm } from "NextPress/db/queries/forms";
import { insertFormSubmission } from "NextPress/db/queries/formSubmissions";
import { loadForm } from "./formCache";
import type { FieldErrors } from "../shared/formChecks";
import { botDetectionOn, rateLimitOf, type FormType } from "../shared/formOptions";
import { hitRateLimit } from "NextPress/rate-limit/hitRateLimit";
import { hashedClientIp } from "NextPress/rate-limit/hashedClientIp";
import { tooManySubmissions } from "NextPress/rate-limit/tooManySubmissions";
import { verifyBotDetection } from "./botDetection";
import { checkNpFormSubmission, type RateLimitRule } from "./checkNpFormSubmission";
import { scheduleFormMails } from "./sendFormMails";
import type { PrepareResult, SubmitResult } from "../shared/sendSubmission";
import { storedFields } from "NextPress/forms/shared/storedFields";
import type { UploadForm } from "NextPress/forms/shared/formTypes";
import { presignNextpressFormFields } from "NextPress/uploads/presignFormFields";
import { commitFormFiles } from "NextPress/uploads/commitFormFiles";
import { submissionSnapshot } from "./submissionSnapshot";

const UNKNOWN_FORM: SubmitResult & PrepareResult ={ ok: false, error: "This form no longer exists." };

function formIdOf(payload: Record<string, unknown>): number | undefined {
  const { formId } = payload;
  if (typeof formId !== "number" || !Number.isInteger(formId) || formId < 1) return undefined;
  return formId;
}

// Thrown in the transaction, so a refused file also rolls back the commits before it.
class FilesRefused extends Error {
  constructor(readonly fieldErrors: FieldErrors) {
    super("files refused");
  }
}

// By id, so a rename of the form between the prepare and the commit does not lose the uploads.
function uploadFormOf(form: StoredForm): UploadForm {
  return { name: `form-${form.id}`, fields: form.fields };
}

// Returns the stored values: each file field holds its committed files from the uploads table.
async function commitAndStore(form: StoredForm, values: Record<string, unknown>, userId: string | undefined) {
  return db.transaction(async (tx) => {
    const commit = await commitFormFiles(uploadFormOf(form), values, tx);
    if (!commit.ok) throw new FilesRefused(commit.fieldErrors);
    await insertFormSubmission({ formId: form.id, userId, ...submissionSnapshot(form, commit.values) }, tx);
    return commit.values;
  });
}

async function storeAndMail(form: StoredForm, values: Record<string, unknown>, userId: string | undefined): Promise<SubmitResult> {
  let storedValues: Record<string, unknown>;
  try {
    storedValues = await commitAndStore(form, values, userId);
  } catch (error) {
    if (error instanceof FilesRefused) return { ok: false, fieldErrors: error.fieldErrors };
    throw error;
  }
  scheduleFormMails(form, storedValues);
  return { ok: true };
}

// A custom target stores its own data.
const ON_VALID_SUBMISSION: Record<
  FormType,
  (form: StoredForm, values: Record<string, unknown>, userId: string | undefined) => Promise<SubmitResult>
> = {
  contact: storeAndMail,
  custom: async () => ({ ok: true }),
};

// The stored limit of the form, or undefined when it is off. A form with the limit off never calls the limiter.
async function formRateLimitRule(form: StoredForm, keySuffix: string): Promise<RateLimitRule | undefined> {
  const { enabled, count, minutes } = rateLimitOf(form.options);
  if (!enabled) return undefined;
  return { countKey: `${form.id}:${await hashedClientIp()}${keySuffix}`, maxCount: count, windowSeconds: minutes * 60 };
}

// The prepare counts on its own key, so a send of a form with files does not use two hits.
async function prepareRateLimitRefusal(form: StoredForm): Promise<{ ok: false; error: string } | undefined> {
  const rule = await formRateLimitRule(form, ":prepare");
  if (!rule) return undefined;

  const hit = hitRateLimit(rule.countKey, rule.maxCount, rule.windowSeconds);
  return hit.allowed ? undefined : tooManySubmissions(hit.retryAfterSeconds);
}

// The prepare checks only the bot token. A saved form accepts a send when Cloudflare cannot be reached.
function checkBotDetection(form: StoredForm, payload: Record<string, unknown>): Promise<SubmitResult> {
  if (!botDetectionOn(form.options)) return Promise.resolve({ ok: true });
  return verifyBotDetection(payload, { failOpen: true });
}

// The payload is untrusted. The prepare signs upload URLs, so it checks the bot token, and the honeypot waits for the submit.
export async function prepareStoredForm(payload: unknown): Promise<PrepareResult> {
  if (!isRecord(payload)) return UNKNOWN_FORM;

  const formId = formIdOf(payload);
  const form = formId === undefined ? undefined : await loadForm(formId);
  if (!form) return UNKNOWN_FORM;

  const refusal = await prepareRateLimitRefusal(form);
  if (refusal) return refusal;

  const botCheck = await checkBotDetection(form, payload);
  if (!botCheck.ok) return botCheck;

  return presignNextpressFormFields(uploadFormOf(form), payload.values);
}

function droppedAsBot(form: StoredForm): SubmitResult {
  console.warn(`[nextpress] forms: honeypot check failed on "${form.name}" (id ${form.id}) -- submission dropped`);
  return { ok: true };
}

// The payload is untrusted. A filled honeypot gets a fake success, so a bot learns nothing.
export async function submitStoredForm(payload: unknown, userId: string | undefined): Promise<SubmitResult> {
  if (!isRecord(payload)) return UNKNOWN_FORM;

  const formId = formIdOf(payload);
  if (formId === undefined) return UNKNOWN_FORM;

  const form = await loadForm(formId);
  if (!form) return UNKNOWN_FORM;

  const rateLimitRule = await formRateLimitRule(form, "");
  const rateLimits = rateLimitRule ? [rateLimitRule] : [];
  // A saved form accepts a send when Cloudflare cannot be reached, so an outage never loses an entry.
  const botCheck = botDetectionOn(form.options) ? { failOpen: true } : false;

  const checked = await checkNpFormSubmission({ fields: storedFields(form.fields) }, payload, {
    honeypot: { onTrap: () => droppedAsBot(form) },
    rateLimits,
    botCheck,
  });
  if (!checked.accepted) return checked.result;

  return ON_VALID_SUBMISSION[form.options.type](form, checked.values, userId);
}
