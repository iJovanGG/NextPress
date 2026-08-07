import { createReadStream } from "node:fs";
import type { Readable } from "node:stream";
import { stat } from "node:fs/promises";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileUploadVisibility } from "NextPress/db/schema/fileUploads";
import { privateBucket, r2Config } from "./config";
// A presigned PUT is the only way bytes reach the bucket -- they never pass
// through this server, so the signed URL's life is the whole upload window.
import { UPLOAD_EXPIRY_SECONDS } from "./uploadFlags";

// Cached on globalThis for the same reason as the db client: Turbopack and Node
// each evaluate this module once and share no module cache, so a gated write
// means two clients. See db/client.ts.
declare global {
  var __NEXTPRESS_R2__: S3Client | undefined;
}

function createClient(): S3Client {
  const config = r2Config();

  return new S3Client({
    // R2 has no regions, but the request signer requires the field to be set.
    region: "auto",
    endpoint: config.endpoint,
    ...(config.pathStyle && { forcePathStyle: true }),
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

function client(): S3Client {
  globalThis.__NEXTPRESS_R2__ ??= createClient();
  return globalThis.__NEXTPRESS_R2__;
}

// Both the content type and the length are signed, so R2 itself rejects a PUT
// that sends a different type or a different number of bytes than the size the
// server approved. Without the length the declared size is only a promise: the
// browser could ask to upload 1KB and then send a gigabyte.
export const UPLOAD_ID_METADATA = "uploadid";

// The variants the worker makes, as `label=size` pairs. Signed like the id, so
// the browser cannot change what the worker is asked to do.
export const SIZES_METADATA = "sizes";

export function presignUpload(
  key: string,
  contentType: string,
  contentLength: number,
  uploadId: string,
  sizes: string,
  visibility: FileUploadVisibility
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: bucketOf(visibility),
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
    // A second PUT to the same URL fails, so the bytes cannot change after the
    // verifier has looked at them.
    IfNoneMatch: "*",
    // Rides on the object itself, because an R2 event notification carries a
    // key and nothing else. The verifier would otherwise have to ask the app
    // which upload a key belongs to, which is the round trip this avoids.
    Metadata: { [UPLOAD_ID_METADATA]: uploadId, [SIZES_METADATA]: sizes },
  });

  return getSignedUrl(client(), command, {
    expiresIn: UPLOAD_EXPIRY_SECONDS,
    // Hoisted into the query string they would be advisory only; as signed
    // headers R2 checks them against the request it actually receives.
    unhoistableHeaders: new Set([
      "content-length",
      "if-none-match",
      `x-amz-meta-${UPLOAD_ID_METADATA}`,
      `x-amz-meta-${SIZES_METADATA}`,
    ]),
  });
}

// A write from this server, for files it generates itself (a page stylesheet).
// Uploads from the browser go through presignUpload instead.
export async function putObject(
  key: string,
  body: string,
  contentType: string,
  cacheControl: string
): Promise<void> {
  await client().send(
    new PutObjectCommand({
      Bucket: r2Config().bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    })
  );
}

// A write from this server of bytes it holds as a stream or a buffer. The length is required:
// S3 refuses a stream of unknown length.
export async function putObjectBody(
  key: string,
  body: Readable | Buffer,
  contentType: string,
  contentLength: number,
  cacheControl: string
): Promise<void> {
  await client().send(
    new PutObjectCommand({
      Bucket: r2Config().bucket,
      Key: key,
      Body: body,
      ContentLength: contentLength,
      ContentType: contentType,
      CacheControl: cacheControl,
    })
  );
}

// A file from disk into the private bucket (addon zips, migration zips).
// Streamed, so the whole file is never held in memory.
export async function putPrivateObject(key: string, filePath: string): Promise<void> {
  const { size } = await stat(filePath);
  await client().send(
    new PutObjectCommand({
      Bucket: privateBucket(),
      Key: key,
      Body: createReadStream(filePath),
      ContentLength: size,
      ContentType: "application/zip",
    })
  );
}

async function readFromBucket(bucket: string, key: string): Promise<Readable> {
  const { Body } = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!Body) throw new Error(`[nextpress] object "${key}" has no body`);

  return Body as Readable;
}

// An object of the public bucket, as a stream.
export function readObject(key: string): Promise<Readable> {
  return readFromBucket(r2Config().bucket, key);
}

// An object of the private bucket, as a stream.
export function readPrivateObject(key: string): Promise<Readable> {
  return readFromBucket(privateBucket(), key);
}

export async function deletePrivateObject(key: string): Promise<void> {
  await client().send(new DeleteObjectCommand({ Bucket: privateBucket(), Key: key }));
}

// ASCII fallback for old clients, and the real name in the RFC 5987 form, so the header stays valid for any name.
function inlineDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^ -~]|["\%]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

// A temporary GET URL for an object of the private bucket. The browser shows the file under the given name.
export function presignPrivateGet(key: string, fileName: string, ttlSeconds: number): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: privateBucket(),
    Key: key,
    ResponseContentDisposition: inlineDisposition(fileName),
  });
  return getSignedUrl(client(), command, { expiresIn: ttlSeconds });
}

async function deleteFromBucket(bucket: string, key: string): Promise<void> {
  await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function deleteObject(key: string): Promise<void> {
  return deleteFromBucket(r2Config().bucket, key);
}

// The bucket follows the visibility that the upload was saved with, not the setting of its field now.
function bucketOf(visibility: FileUploadVisibility): string {
  return visibility === "private" ? privateBucket() : r2Config().bucket;
}

// Everything under one upload's folder. A verifier deletes its own objects when
// it rejects an upload, so this is for the uploads no verifier ever reached:
// the sweep cannot name variant keys that were never reported.
export async function deleteUploadFolder(prefix: string, visibility: FileUploadVisibility): Promise<void> {
  const bucket = bucketOf(visibility);
  let token: string | undefined;

  do {
    const listed = await client().send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `${prefix}/`,
        ContinuationToken: token,
      })
    );

    const keys = (listed.Contents ?? [])
      .map((object) => object.Key)
      .filter((key): key is string => Boolean(key));

    // One at a time rather than DeleteObjects: the batch API reports per-key
    // failures in its response body, and a partial delete read as success is
    // how an object outlives the record that named it.
    await Promise.all(keys.map((key) => deleteFromBucket(bucket, key)));

    token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (token);
}
