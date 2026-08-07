import { isRecord } from "NextPress/helpers/isRecord";
import { isFileField, type StoredFormField } from "../shared/formTypes";
import { richTextProblem } from "./validateFields";
import { EMAIL_PATTERN } from "../shared/formChecks";
import { FORM_TYPES, isEmailField, type FormOptions, type FormType } from "../shared/formOptions";

// "//host" is an outside URL without a scheme, not a site path.
const TARGET_URL_PATTERN = /^(\/(?!\/)|https?:\/\/)/;

const BOOLEAN_KEYS = ["sendConfirmation", "sendAgain"] as const;

const TEXT_KEYS = ["sendTo", "confirmationField", "targetUrl", "sendAgainLabel"] as const;

const OPTION_KEYS: readonly string[] = ["type", ...BOOLEAN_KEYS, ...TEXT_KEYS, "prepareUrl", "successText", "botDetection", "rateLimit"];

const RATE_LIMIT_KEYS: readonly string[] = ["enabled", "count", "minutes"];

// Empty is allowed: a form may only store its submissions.
function sendToProblem(sendTo: string): string | undefined {
  if (sendTo.trim() === "") return undefined;

  const addresses = sendTo.split(",").map((address) => address.trim());
  const invalid = addresses.find((address) => !EMAIL_PATTERN.test(address));
  return invalid === undefined ? undefined : `Send to has an invalid address: ${invalid || "(empty)"}.`;
}

function confirmationProblem(options: FormOptions, fields: readonly StoredFormField[]): string | undefined {
  if (!options.sendConfirmation) return undefined;

  const field = fields.find((candidate) => candidate.control.name === options.confirmationField);
  return field && isEmailField(field) ? undefined : "Select the email field for the confirmation.";
}

// A contact form always prepares with the core action, so a prepare URL left from the custom type is ignored.
function contactProblem(options: FormOptions, fields: readonly StoredFormField[]): string | undefined {
  return sendToProblem(options.sendTo) ?? confirmationProblem(options, fields);
}

function targetProblem(options: FormOptions): string | undefined {
  if (options.targetUrl.trim() === "") return "The target URL is required.";
  if (!TARGET_URL_PATTERN.test(options.targetUrl)) {
    return "The target URL must start with /, http:// or https://.";
  }
  return undefined;
}

function prepareProblem(options: FormOptions, fields: readonly StoredFormField[]): string | undefined {
  const prepareUrl = options.prepareUrl?.trim() ?? "";
  const hasFileField = fields.some(isFileField);
  if (prepareUrl === "") return hasFileField ? "A form with a file field needs a prepare URL." : undefined;

  if (TARGET_URL_PATTERN.test(prepareUrl)) return undefined;
  return "The prepare URL must start with /, http:// or https://.";
}

function customProblem(options: FormOptions, fields: readonly StoredFormField[]): string | undefined {
  return targetProblem(options) ?? prepareProblem(options, fields);
}

const TYPE_PROBLEMS: Record<FormType, (options: FormOptions, fields: readonly StoredFormField[]) => string | undefined> = {
  contact: contactProblem,
  custom: customProblem,
};

function isFormType(value: unknown): value is FormType {
  return (FORM_TYPES as readonly unknown[]).includes(value);
}

function isWholeNumberFromOne(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function rateLimitProblem(rateLimit: unknown): string | undefined {
  if (rateLimit === undefined) return undefined;
  if (!isRecord(rateLimit) || Object.keys(rateLimit).some((key) => !RATE_LIMIT_KEYS.includes(key))) {
    return "The option rateLimit must have enabled, count and minutes.";
  }
  if (typeof rateLimit.enabled !== "boolean") return "The rate limit option enabled must be true or false.";
  if (!isWholeNumberFromOne(rateLimit.count)) return "The rate limit count must be a whole number of 1 or more.";
  if (!isWholeNumberFromOne(rateLimit.minutes)) return "The rate limit minutes must be a whole number of 1 or more.";
  return undefined;
}

function shapeProblem(options: Record<string, unknown>): string | undefined {
  const unknownKey = Object.keys(options).find((key) => !OPTION_KEYS.includes(key));
  if (unknownKey) return `The form options do not have the property ${unknownKey}.`;

  if (!isFormType(options.type)) return "The form type is not known.";

  const notBoolean = BOOLEAN_KEYS.find((key) => typeof options[key] !== "boolean");
  if (notBoolean) return `The option ${notBoolean} must be true or false.`;

  const notText = TEXT_KEYS.find((key) => typeof options[key] !== "string");
  if (notText) return `The option ${notText} must be text.`;
  if (options.prepareUrl !== undefined && typeof options.prepareUrl !== "string") {
    return "The option prepareUrl must be text.";
  }
  if (options.botDetection !== undefined && typeof options.botDetection !== "boolean") {
    return "The option botDetection must be true or false.";
  }

  const rateProblem = rateLimitProblem(options.rateLimit);
  if (rateProblem) return rateProblem;

  return richTextProblem(options.successText, "success text");
}

// The fields are already valid.
export function formOptionsProblem(options: unknown, fields: readonly StoredFormField[]): string | undefined {
  if (!isRecord(options)) return "The form options are required.";

  const problem = shapeProblem(options);
  if (problem) return problem;

  const checked = options as unknown as FormOptions;
  return TYPE_PROBLEMS[checked.type](checked, fields);
}
