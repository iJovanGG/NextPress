import { listFormSubmissions, type FormSubmission } from "NextPress/db/queries/formSubmissions";
import { withFileLinks } from "./submissionFiles";

// A file field holds file links in place of its stored files.
export async function listSubmissionsOf(
  formId: number,
  page: number,
  perPage: number
): Promise<{ submissions: FormSubmission[]; total: number }> {
  const { submissions, total } = await listFormSubmissions(formId, page, perPage);
  return { submissions: withFileLinks(submissions), total };
}
