import { expect, test, vi } from "vitest";
import type { FormSubmission } from "NextPress/db/queries/formSubmissions";

vi.mock("NextPress/media/config", () => ({ publicUrl: (key: string) => `https://cdn.test/${key}` }));

const { withFileLinks } = await import("NextPress/forms/server/submissionFiles");

const ID = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

function submissionWith(files: unknown[]): FormSubmission {
  return {
    id: 1,
    fields: [{ name: "cv", label: "CV", type: "fileupload", value: files }],
    userName: null,
    submittedBy: null,
    createdAt: new Date(),
    readByDate: null,
    readByName: null,
  };
}

test("a private file links to the cpanel route with its upload id, and a public file to its public URL", () => {
  const [listed] = withFileLinks([
    submissionWith([
      { uploadId: ID, name: "id.pdf", key: "2026/11/a/original.pdf", private: true },
      { uploadId: "x", name: "cv.pdf", key: "2026/11/b/original.pdf" },
    ]),
  ]);

  expect(listed.fields[0].value).toEqual([
    { name: "id.pdf", url: `/cpanel/uploads/form/${ID}` },
    { name: "cv.pdf", url: "https://cdn.test/2026/11/b/original.pdf" },
  ]);
});
