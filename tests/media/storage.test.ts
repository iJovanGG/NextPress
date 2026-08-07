import { beforeEach, expect, test, vi } from "vitest";
import { Readable } from "node:stream";

const sent = vi.hoisted(() => [] as { name: string; input: Record<string, unknown> }[]);
const body = vi.hoisted(() => ({ value: undefined as unknown }));

vi.mock("@aws-sdk/client-s3", () => {
  const command = (name: string) =>
    class {
      input: Record<string, unknown>;
      constructor(input: Record<string, unknown>) {
        this.input = input;
        sent.push({ name, input });
      }
    };
  return {
    S3Client: class {
      send = async () => ({ Body: body.value });
    },
    PutObjectCommand: command("put"),
    GetObjectCommand: command("get"),
    DeleteObjectCommand: command("delete"),
    ListObjectsV2Command: command("list"),
  };
});
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: vi.fn() }));
vi.mock("NextPress/media/config", () => ({
  r2Config: () => ({ bucket: "public-bucket", endpoint: "http://x", accessKeyId: "a", secretAccessKey: "b" }),
  privateBucket: () => "private-bucket",
}));

const storage = await import("NextPress/media/storage");

beforeEach(() => {
  sent.length = 0;
  body.value = Readable.from(["bytes"]);
});

test("readObject streams an object of the public bucket", async () => {
  const stream = await storage.readObject("media/a.jpg");

  expect(stream).toBe(body.value);
  expect(sent).toEqual([{ name: "get", input: { Bucket: "public-bucket", Key: "media/a.jpg" } }]);
});

test("readPrivateObject streams an object of the private bucket", async () => {
  await storage.readPrivateObject("zips/a.zip");

  expect(sent).toEqual([{ name: "get", input: { Bucket: "private-bucket", Key: "zips/a.zip" } }]);
});

test("a read of an object with no body throws", async () => {
  body.value = undefined;

  await expect(storage.readObject("media/a.jpg")).rejects.toThrow('object "media/a.jpg" has no body');
});

test("putObjectBody uploads a stream with its length to the public bucket", async () => {
  await storage.putObjectBody("media/a.jpg", Readable.from(["abc"]), "image/jpeg", 3, "public");

  expect(sent).toEqual([
    {
      name: "put",
      input: expect.objectContaining({ Bucket: "public-bucket", Key: "media/a.jpg", ContentLength: 3, ContentType: "image/jpeg", CacheControl: "public" }),
    },
  ]);
});

test("presignUpload signs a create-only PUT", async () => {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");

  await storage.presignUpload("media/a/original.jpg", "image/jpeg", 10, "u-1", "thumb=400", "private");

  expect(sent[0].input).toMatchObject({ IfNoneMatch: "*" });
  const options = vi.mocked(getSignedUrl).mock.calls.at(-1)?.[2] as { unhoistableHeaders: Set<string> };
  expect(options.unhoistableHeaders.has("if-none-match")).toBe(true);
});

test("deletePrivateObject deletes from the private bucket", async () => {
  await storage.deletePrivateObject("zips/a.zip");

  expect(sent).toEqual([{ name: "delete", input: { Bucket: "private-bucket", Key: "zips/a.zip" } }]);
});

test("putPrivateObject uploads a local file to the private bucket as a zip", async () => {
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const filePath = `${mkdtempSync(`${tmpdir()}/np-storage-`)}/a.zip`;
  writeFileSync(filePath, "12345");

  await storage.putPrivateObject("zips/a.zip", filePath);

  expect(sent).toEqual([
    {
      name: "put",
      input: expect.objectContaining({
        Bucket: "private-bucket",
        Key: "zips/a.zip",
        ContentLength: 5,
        ContentType: "application/zip",
      }),
    },
  ]);
});

test("deleteUploadFolder lists the folder in the private bucket for a private upload", async () => {
  await storage.deleteUploadFolder("2026/11/abc", "private");

  expect(sent).toEqual([{ name: "list", input: expect.objectContaining({ Bucket: "private-bucket", Prefix: "2026/11/abc/" }) }]);
});

test("deleteUploadFolder lists the folder in the public bucket for a public upload", async () => {
  await storage.deleteUploadFolder("2026/11/abc", "public");

  expect(sent).toEqual([{ name: "list", input: expect.objectContaining({ Bucket: "public-bucket", Prefix: "2026/11/abc/" }) }]);
});

test("presignPrivateGet signs a GET in the private bucket that shows the file inline under its name", async () => {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");

  await storage.presignPrivateGet("2026/11/a/original.pdf", "Résumé \"final\".pdf", 60);

  expect(sent[0].name).toBe("get");
  expect(sent[0].input).toMatchObject({ Bucket: "private-bucket", Key: "2026/11/a/original.pdf" });
  const disposition = sent[0].input.ResponseContentDisposition as string;
  expect(disposition).toBe(`inline; filename="R_sum_ _final_.pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%22final%22.pdf`);
  expect(/^[\x20-\x7e]*$/.test(disposition)).toBe(true);
  expect(vi.mocked(getSignedUrl).mock.calls.at(-1)?.[2]).toEqual({ expiresIn: 60 });
});
