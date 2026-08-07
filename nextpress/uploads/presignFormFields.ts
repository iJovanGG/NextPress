import { storedFields } from "NextPress/forms/shared/storedFields";
import { isRecord } from "NextPress/helpers/isRecord";
import { checkPreparedFields } from "NextPress/forms/shared/formChecks";
import { assertUploadFormName, fileFieldScope, isFileField, type FileField, type UploadForm } from "NextPress/forms/shared/formTypes";
import type { PrepareResult } from "NextPress/forms/shared/sendSubmission";
import type { UploadTicket } from "NextPress/media/uploadTicket";
import type { FileChoice } from "NextPress/components/input-controls/basicValidators";
import { assertUploadSetup, presignFile } from "./presignFile";

const DEFAULT_UPLOAD_TYPE = "form";

const NOT_PREPARED: PrepareResult = { ok: false, error: "The files could not be prepared." };

// The type of a public field falls back to "form". A private field must name its own.
function uploadTypeOf(field: FileField): string {
  const { uploadType } = field.control;
  if (uploadType !== undefined) return uploadType;
  if (field.control.private) throw new Error(`[nextpress] the private file field "${field.control.name}" has no upload type`);
  return DEFAULT_UPLOAD_TYPE;
}

function assertFieldSetup(field: FileField): void {
  const setup = { uploadLocation: field.control.uploadLocation, uploadType: uploadTypeOf(field) };
  assertUploadSetup(setup, `the file field "${field.control.name}"`);
}

function presignFieldFile(formName: string, field: FileField, file: FileChoice): Promise<UploadTicket> {
  const { uploadLocation, uploadValidTime, sizeVariants } = field.control;

  return presignFile({
    file,
    uploadLocation,
    scope: fileFieldScope(formName, field),
    uploadType: uploadTypeOf(field),
    visibility: field.control.private ? "private" : "public",
    validTime: uploadValidTime,
    sizeVariants,
  });
}

async function presignField(formName: string, field: FileField, files: FileChoice[]): Promise<UploadTicket[]> {
  const tickets: UploadTicket[] = [];
  for (const file of files) tickets.push(await presignFieldFile(formName, field, file));
  return tickets;
}

async function presignFields(formName: string, fileFields: FileField[], posted: Record<string, unknown>): Promise<PrepareResult> {
  const tickets: Record<string, UploadTicket[]> = {};
  try {
    for (const field of fileFields) {
      // checkPreparedFields has checked the list.
      const files = (posted[field.control.name] ?? []) as FileChoice[];
      tickets[field.control.name] = await presignField(formName, field, files);
    }
  } catch (error) {
    // The pending records stay, and the stranded sweep removes them.
    console.error("[nextpress] forms: the files could not be prepared", error);
    return NOT_PREPARED;
  }
  return { ok: true, tickets };
}

// Checks every field, with file fields by their file descriptions. When all pass,
// one upload ticket for each file. The honeypot is the submit's job.
export async function presignNextpressFormFields(
  form: UploadForm,
  values: unknown
): Promise<PrepareResult> {
  assertUploadFormName(form.name);
  const fileFields = form.fields.filter(isFileField);
  fileFields.forEach(assertFieldSetup);

  const posted = isRecord(values) ? values : {};
  const { fieldErrors } = checkPreparedFields(storedFields(form.fields), posted);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  return presignFields(form.name, fileFields, posted);
}
