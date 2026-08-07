// Stands in for the two Cloudflare media workers, their queues, and the R2
// event. MinIO posts each new object here; the real scripts/workers code runs
// unchanged, against fakes of the bindings it reads. Start it with tsx.

import { createServer } from "node:http";
import { S3Client } from "@aws-sdk/client-s3";
import optimise from "./workers/optimise.ts";
import notify from "./workers/notify.ts";
import { createBucketFake } from "./dev-media/bucketFake.ts";
import { convertEvent } from "./dev-media/convertEvent.ts";
import { createImagesFake } from "./dev-media/imagesFake.ts";
import { createQueue } from "./dev-media/queueShim.ts";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local: the variables come from the shell.
}

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`[dev-media] ${name} is not set -- see .env.example`);
    process.exit(1);
  }
  return value;
}

const PORT = 9100;
const endpoint = required("R2_ENDPOINT");
const bucket = required("R2_BUCKET");
const privateBucket = required("R2_PRIVATE_BUCKET");
const appUrl = process.env.DOMAIN_URL ?? "http://localhost:3000";

const client = new S3Client({
  region: "auto",
  endpoint,
  forcePathStyle: true,
  credentials: {
    accessKeyId: required("R2_ACCESS_KEY_ID"),
    secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
  },
});

const notifyEnv = {
  NOTIFY_ENDPOINT: `${appUrl}/api/media/result`,
  NOTIFY_SECRET: required("NEXTPRESS_MEDIA_SECRET"),
};

// max_retries in wrangler.notify.jsonc and wrangler.jsonc.
const notifyQueue = createQueue({
  name: "notify",
  maxRetries: 5,
  handler: (batch) => notify.queue(batch, notifyEnv),
});

// The fakes cover only what the workers call. Buckets (public and private): head, get (whole or
// ranged), put, list with cursor, delete. Images: info, input().transform().output().
// Results: send. A worker that calls more needs its fake extended.
const env = {
  MEDIA_BUCKET: createBucketFake(client, bucket),
  PRIVATE_BUCKET: createBucketFake(client, privateBucket),
  PRIVATE_BUCKET_NAME: privateBucket,
  IMAGES: createImagesFake(),
  RESULTS: { send: (result) => notifyQueue.send(result) },
};

const optimiseQueue = createQueue({
  name: "optimise",
  maxRetries: 3,
  handler: (batch) => optimise.queue(batch, env),
});

createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", async () => {
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      for (const event of convertEvent(body)) await optimiseQueue.send(event);
      response.writeHead(200).end("ok");
    } catch (cause) {
      console.error("[dev-media] bad webhook body", cause);
      response.writeHead(400).end("bad request");
    }
  });
}).listen(PORT, "0.0.0.0", () => {
  console.log(`[dev-media] listening on :${PORT}, store ${endpoint}, app ${appUrl}`);
});
