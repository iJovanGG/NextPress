import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

// The R2 bucket binding, over an S3 client. Only the methods that
// scripts/workers/optimise.ts calls: head, get (whole or ranged), put, list, delete.

function isMissing(cause: unknown): boolean {
  const error = cause as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    error.name === "NotFound" ||
    error.name === "NoSuchKey" ||
    error.$metadata?.httpStatusCode === 404
  );
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

export function createBucketFake(client: S3Client, bucket: string) {
  return {
    async head(key: string) {
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: bucket, Key: key })
        );
        return { size: head.ContentLength ?? 0, customMetadata: head.Metadata };
      } catch (cause) {
        if (isMissing(cause)) return null;
        throw cause;
      }
    },

    async get(key: string, options?: { range?: { offset: number; length: number } }) {
      const range = options?.range;
      try {
        const object = await client.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: key,
            ...(range && {
              Range: `bytes=${range.offset}-${range.offset + range.length - 1}`,
            }),
          })
        );
        const bytes = await object.Body!.transformToByteArray();
        return { arrayBuffer: async () => toArrayBuffer(bytes) };
      } catch (cause) {
        if (isMissing(cause)) return null;
        throw cause;
      }
    },

    async put(
      key: string,
      bytes: ArrayBuffer,
      options?: { httpMetadata?: { contentType?: string } }
    ) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: new Uint8Array(bytes),
          ContentType: options?.httpMetadata?.contentType,
        })
      );
    },

    async list(options: { prefix?: string; cursor?: string }) {
      const listed = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: options.prefix,
          ContinuationToken: options.cursor,
        })
      );
      return {
        objects: (listed.Contents ?? []).map((object) => ({ key: object.Key! })),
        truncated: listed.IsTruncated ?? false,
        cursor: listed.NextContinuationToken,
      };
    },

    async delete(key: string) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
