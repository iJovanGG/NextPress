import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { commitFiles } = await import("NextPress/uploads/commitFiles");
const { createFileUpload } = await import("NextPress/db/queries/fileUploads");

const SCOPE = "profile:id";
const RULES = { fileTypes: ["application/pdf"], maxFileSize: 1024 * 1024, multiple: true, maxFiles: 2 };

async function upload(status: string, visibility: "public" | "private" = "private", scope = SCOPE): Promise<string> {
  const uploadId = await createFileUpload({
    key: `2026/11/${crypto.randomUUID()}/original.pdf`,
    scope,
    name: "id.pdf",
    validUntil: new Date(Date.now() + 60_000),
    uploadType: "profile",
    visibility,
  });
  const fileData = { name: "id.pdf", mimeType: "application/pdf", size: 100, key: `k/${uploadId}/original.pdf` };
  await rawTestSql`update file_uploads set status = ${status}, file_data = ${JSON.stringify(fileData)}::jsonb where id = ${uploadId}`;
  return uploadId;
}

async function statusOf(uploadId: string): Promise<string> {
  const [found] = await rawTestSql`select status from file_uploads where id = ${uploadId}`;
  return found.status;
}

beforeEach(truncateAll);

afterAll(closeTestDb);

test("ready uploads of the scope are committed, and the files come back in the order of the ids", async () => {
  const first = await upload("ready");
  const second = await upload("ready", "public");

  const result = await commitFiles({ uploadIds: [second, first], scope: SCOPE, rules: RULES }, testDb);

  expect(result).toEqual({
    ok: true,
    files: [
      { uploadId: second, name: "id.pdf", key: `k/${second}/original.pdf` },
      { uploadId: first, name: "id.pdf", key: `k/${first}/original.pdf`, private: true },
    ],
  });
  expect(await statusOf(first)).toBe("committed");
});

test.each([
  ["an upload that is not ready", async () => [await upload("pending")], "The file id.pdf is not ready."],
  ["an upload of another scope", async () => [await upload("ready", "private", "other:x")], "A file was not found. Upload it again."],
  ["too many files", async () => [await upload("ready"), await upload("ready"), await upload("ready")], expect.any(String)],
])("%s gives an error and commits nothing", async (_name, makeIds, error) => {
  const uploadIds = await makeIds();

  const result = await commitFiles({ uploadIds, scope: SCOPE, rules: RULES }, testDb);

  expect(result).toEqual({ ok: false, error });
  expect(await rawTestSql`select id from file_uploads where status = 'committed'`).toEqual([]);
});

test("an upload past its deadline gives the too late error", async () => {
  const uploadId = await upload("ready");
  await rawTestSql`update file_uploads set valid_until = now() - interval '1 minute' where id = ${uploadId}`;

  const result = await commitFiles({ uploadIds: [uploadId], scope: SCOPE, rules: RULES }, testDb);

  expect(result).toEqual({ ok: false, error: "The time to send a file is over. Upload it again." });
});
