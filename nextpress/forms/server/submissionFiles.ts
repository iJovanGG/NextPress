import type { FormSubmission } from "NextPress/db/queries/formSubmissions";
import { publicUrl } from "NextPress/media/config";
import { privateFileRoute } from "../shared/privateFileRoute";
import { storedFilesIn, type StoredFile, type SubmissionField } from "../shared/formTypes";

// A committed file as the submission table shows it.
export interface FileLink {
  name: string;
  // A private file links to a route of this site, which checks the user.
  url: string;
}

function linkOf(file: StoredFile): FileLink {
  const url = file.private ? privateFileRoute(file.uploadId) : publicUrl(file.key);
  return { name: file.name, url };
}

function withLinks(field: SubmissionField): SubmissionField {
  // A value that is not a file list shows as text.
  if (field.type !== "fileupload" || !Array.isArray(field.value)) return field;
  const links: FileLink[] = storedFilesIn(field.value).map(linkOf);
  return { ...field, value: links };
}

// Each file field of each submission as file links. The URL is made here, never stored.
export function withFileLinks(submissions: FormSubmission[]): FormSubmission[] {
  return submissions.map((submission) => ({ ...submission, fields: submission.fields.map(withLinks) }));
}
