import { expect, test } from "vitest";
import { cleanFileName, validateFileChoices } from "NextPress/components/input-controls/basicValidators";
import { fileChoicesProblem } from "NextPress/forms/shared/formChecks";

const MB = 1024 * 1024;

const RULES = { fileTypes: ["application/pdf", "image/png"], maxFileSize: 8 * MB, multiple: true, maxFiles: 2 };

const PDF = { name: "cv.pdf", type: "application/pdf", size: MB };

test("files of an accepted type and size pass", () => {
  const png = { name: "photo.png", type: "image/png", size: 4 * MB };

  expect(validateFileChoices(RULES, [PDF, png])).toBeUndefined();
  expect(validateFileChoices(RULES, [])).toBeUndefined();
});

test.each<[string, unknown, string]>([
  ["a value that is not a list", PDF, "Must be a list of files."],
  ["an item that is not a file description", [{ name: "cv.pdf" }], "Must be a list of files."],
  ["more files than the field takes", [PDF, PDF, PDF], "Send at most 2 files."],
  ["a type the field does not accept", [{ ...PDF, type: "image/jpeg" }], "The file cv.pdf has a type that this field does not accept."],
  ["an empty type", [{ ...PDF, type: "" }], "The file cv.pdf has a type that this field does not accept."],
  ["an empty file", [{ ...PDF, size: 0 }], "The file cv.pdf is empty."],
  ["a file over the field limit", [{ ...PDF, size: 9 * MB }], "The file cv.pdf is larger than 8MB."],
  ["an image over the type limit", [{ name: "a.png", type: "image/png", size: 6 * MB }], "The file a.png is larger than 5MB."],
  ["an empty name", [{ ...PDF, name: "  " }], "A file has no name."],
  ["a name longer than 255 characters", [{ ...PDF, name: `${"a".repeat(252)}.pdf` }], "A file name is longer than 255 characters."],
])("refuses %s", (_name, files, error) => {
  expect(validateFileChoices(RULES, files)).toBe(error);
});

test("a single-file field takes one file", () => {
  const single = { ...RULES, multiple: false, maxFiles: undefined };

  expect(validateFileChoices(single, [PDF])).toBeUndefined();
  expect(validateFileChoices(single, [PDF, PDF])).toBe("Send only one file.");
});

test("a clean name is trimmed and keeps only the base name", () => {
  expect(cleanFileName("  C:\\Users\\me\\cv.pdf ")).toBe("cv.pdf");
  expect(cleanFileName("../../etc/passwd")).toBe("passwd");
});

test("a required file field with no files fails, and an optional one passes", () => {
  const control = { type: "fileupload" as const, name: "cv", uploadLocation: "forms/7", uploadValidTime: 1800, ...RULES };
  const field = (required: boolean) => ({ key: "cv", label: "CV", control: { ...control, required } });

  expect(fileChoicesProblem(field(true), [])).toBe("This field is required.");
  expect(fileChoicesProblem(field(true), undefined)).toBe("This field is required.");
  expect(fileChoicesProblem(field(false), [])).toBeUndefined();
  expect(fileChoicesProblem(field(true), [PDF])).toBeUndefined();
});
