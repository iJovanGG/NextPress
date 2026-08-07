import { isRecord } from "NextPress/helpers/isRecord";
import { hashedText } from "NextPress/rate-limit/hashedClientIp";

// From the raw post: the limits run before the field check. Case and spaces do not make a new key.
// "" when the post has no email.
export function hashedEmailOf(payload: unknown): string {
  const values = isRecord(payload) && isRecord(payload.values) ? payload.values : {};
  const email = typeof values.email === "string" ? values.email.trim().toLowerCase() : "";
  return email === "" ? "" : hashedText(email);
}
