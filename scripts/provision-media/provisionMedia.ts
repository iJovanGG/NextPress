import type { CloudflareApi, CloudflareQueue } from "./cloudflareApi";
import {
  BUCKET_EVENT_ACTIONS,
  MEDIA_QUEUES,
  NOTIFY_ENDPOINT_NAME,
  NOTIFY_SECRET_NAME,
  NOTIFY_WORKER,
  OPTIMISE_WORKER,
  WORKER_COMPATIBILITY_DATE,
  optimiseBindings,
  type MediaWorker,
  type WorkerBinding,
} from "./mediaDefinition";

export interface ProvisionLog {
  info(line: string): void;
  error(line: string): void;
}

export interface ProvisionOptions {
  api: CloudflareApi;
  log: ProvisionLog;
  bucket: string;
  privateBucket: string;
  // What the notify worker holds as secrets. Unset values fail the notify
  // worker only, at the point where it would be created.
  notifySecret: string | undefined;
  notifyEndpoint: string | undefined;
  readBundle(file: string): Promise<string>;
  // Uploads a worker that already has its consumer, and sets its secrets again.
  replaceWorkers?: boolean;
}

// Each step checks first and creates only what is missing; the first failure
// is logged and ends the run. It never throws, so a Cloudflare outage cannot
// stop the site from starting.
export async function provisionMedia(options: ProvisionOptions): Promise<boolean> {
  const { api, log } = options;
  const say = (line: string) =>
    log.info(`[nextpress] media provisioning: ${line}`);

  try {
    const queues = await step("queues", () => ensureQueues(api, say));

    await ensureWorker(options, say, queues, {
      worker: OPTIMISE_WORKER,
      bindings: optimiseBindings(options.bucket, options.privateBucket),
      secrets: () => ({}),
    });

    await ensureWorker(options, say, queues, {
      worker: NOTIFY_WORKER,
      bindings: [],
      secrets: () => ({
        [NOTIFY_SECRET_NAME]: need(options.notifySecret, "NEXTPRESS_MEDIA_SECRET"),
        [NOTIFY_ENDPOINT_NAME]: need(options.notifyEndpoint, "DOMAIN_URL"),
      }),
    });

    const uploadsId = need(queues.get(MEDIA_QUEUES.uploads), "the uploads queue id");
    for (const bucket of [options.bucket, options.privateBucket]) {
      await step(`event rule of bucket ${bucket}`, () =>
        ensureEventRule(api, say, bucket, uploadsId)
      );
    }
    return true;
  } catch (cause) {
    log.error(
      `[nextpress] media provisioning: ${cause instanceof Error ? cause.message : String(cause)}`
    );
    return false;
  }
}

async function step<T>(label: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${label} failed: ${reason}`);
  }
}

function need(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function ensureQueues(
  api: CloudflareApi,
  say: (line: string) => void
): Promise<Map<string, string>> {
  const ids = new Map(
    (await api.listQueues()).map((queue) => [queue.queueName, queue.queueId])
  );

  for (const name of Object.values(MEDIA_QUEUES)) {
    const known = ids.get(name);
    if (known) {
      say(`queue ${name} found`);
      continue;
    }
    const { queue, created } = await createQueueOrFindIt(api, name);
    ids.set(name, queue.queueId);
    say(`queue ${name} ${created ? "created" : "found"}`);
  }
  return ids;
}

// Another instance may create the queue between the list and the create.
async function createQueueOrFindIt(
  api: CloudflareApi,
  name: string
): Promise<{ queue: CloudflareQueue; created: boolean }> {
  try {
    return { queue: await api.createQueue(name), created: true };
  } catch (cause) {
    const made = (await api.listQueues()).find((queue) => queue.queueName === name);
    if (!made) throw cause;
    return { queue: made, created: false };
  }
}

// A worker is found by the consumer of its queue. A worker without one is
// uploaded, which also covers a run that stopped between the two.
async function ensureWorker(
  options: ProvisionOptions,
  say: (line: string) => void,
  queues: Map<string, string>,
  spec: {
    worker: MediaWorker;
    bindings: WorkerBinding[];
    secrets: () => Record<string, string>;
  }
): Promise<void> {
  const { api, readBundle } = options;
  const { worker } = spec;
  const queueId = need(queues.get(worker.queue), `the id of queue ${worker.queue}`);

  const consumers = await step(`worker ${worker.script}`, () =>
    api.listConsumerScripts(queueId)
  );
  const attached = consumers.includes(worker.script);
  if (attached && !options.replaceWorkers) {
    say(`worker ${worker.script} found`);
    say(`consumer of ${worker.queue} found`);
    return;
  }

  await step(`worker ${worker.script}`, async () => {
    const secrets = spec.secrets();
    await api.uploadWorker({
      script: worker.script,
      file: worker.file,
      source: await readBundle(worker.file),
      compatibilityDate: WORKER_COMPATIBILITY_DATE,
      compatibilityFlags: worker.compatibilityFlags,
      bindings: spec.bindings,
    });
    say(`worker ${worker.script} ${attached ? "updated" : "created"}`);

    const names = Object.keys(secrets);
    for (const name of names) {
      await api.setSecret(worker.script, name, secrets[name]!);
    }
    if (names.length > 0) say(`secrets ${names.join(" and ")} set on ${worker.script}`);
  });

  if (attached) {
    say(`consumer of ${worker.queue} found`);
    return;
  }

  await step(`consumer of ${worker.queue}`, async () => {
    await api.attachConsumer(queueId, {
      script: worker.script,
      deadLetterQueue: MEDIA_QUEUES.dead,
      ...worker.consumer,
    });
    say(`consumer of ${worker.queue} created`);
  });
}

// The rule is found by its PutObject action: another rule on the bucket, for
// another purpose, does not start the pipeline.
async function ensureEventRule(
  api: CloudflareApi,
  say: (line: string) => void,
  bucket: string,
  queueId: string
): Promise<void> {
  const rules = await api.listEventActions(bucket, queueId);
  if (rules.some((actions) => actions.includes(BUCKET_EVENT_ACTIONS[0]!))) {
    say(`event rule of bucket ${bucket} found`);
    return;
  }
  await api.addEventRule(bucket, queueId, BUCKET_EVENT_ACTIONS);
  say(`event rule of bucket ${bucket} created`);
}
