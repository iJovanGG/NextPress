// The form result of a blocked hit, for the submit and the prepare of a form. One text for the comment form, the saved forms and the code forms.
export function tooManySubmissions(retryAfterSeconds: number): { ok: false; error: string } {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return { ok: false, error: `Too many submissions. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` };
}
