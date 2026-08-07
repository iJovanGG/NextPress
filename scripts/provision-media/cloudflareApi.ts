// The few Cloudflare REST calls the media provisioning makes.

import type { WorkerBinding } from "./mediaDefinition";

export interface CloudflareQueue {
  queueName: string;
  queueId: string;
}

export interface WorkerUpload {
  script: string;
  // The module name, which is also the file name of the code part.
  file: string;
  source: string;
  compatibilityDate: string;
  compatibilityFlags: string[];
  bindings: WorkerBinding[];
}

export interface ConsumerAttachment {
  script: string;
  deadLetterQueue: string;
  maxBatchSize: number;
  maxBatchTimeoutMs: number;
  maxRetries: number;
}

// What a failed call says, apart from the message: a caller may act on it.
export class CloudflareError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly codes: number[]
  ) {
    super(message);
  }
}

export interface CloudflareApi {
  listQueues(): Promise<CloudflareQueue[]>;
  createQueue(name: string): Promise<CloudflareQueue>;
  // The names of the scripts that consume the queue.
  listConsumerScripts(queueId: string): Promise<string[]>;
  attachConsumer(queueId: string, consumer: ConsumerAttachment): Promise<void>;
  uploadWorker(upload: WorkerUpload): Promise<void>;
  setSecret(script: string, name: string, value: string): Promise<void>;
  // The actions of every rule on the bucket for this queue. None is an empty list.
  listEventActions(bucket: string, queueId: string): Promise<string[][]>;
  addEventRule(bucket: string, queueId: string, actions: string[]): Promise<void>;
}

interface Envelope<T> {
  success: boolean;
  errors?: { code: number; message: string }[];
  result: T;
  result_info?: { total_pages?: number };
}

interface QueueBody {
  queue_name: string;
  queue_id: string;
}

interface RulesBody {
  rules: { actions: string[] }[];
}

interface ConsumerBody {
  script?: string;
  script_name?: string;
}

// R2 answers this when the bucket has no event rule for the queue.
const NO_EVENT_RULE = 11015;

const BASE = "https://api.cloudflare.com/client/v4";

export function createCloudflareApi(options: {
  token: string;
  accountId: string;
  fetch?: typeof fetch;
}): CloudflareApi {
  const send = options.fetch ?? fetch;
  const account = `${BASE}/accounts/${options.accountId}`;

  async function call<T>(
    method: string,
    path: string,
    body?: { json?: unknown; form?: FormData },
    hidden: string[] = []
  ): Promise<Envelope<T>> {
    // The message never holds the token or a secret, even when Cloudflare
    // echoes one back.
    const describe = (text: string) =>
      [options.token, ...hidden]
        .filter(Boolean)
        .reduce((safe, value) => safe.split(value).join("[hidden]"), text);

    const response = await send(`${account}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${options.token}`,
        ...(body?.json !== undefined && { "content-type": "application/json" }),
      },
      body: body?.form ?? (body?.json === undefined ? undefined : JSON.stringify(body.json)),
    });

    const text = await response.text();
    let envelope: Envelope<T> | undefined;
    try {
      envelope = JSON.parse(text);
    } catch {
      // A non-JSON answer is reported below with its status.
    }

    if (!response.ok || !envelope?.success) {
      const reasons = envelope?.errors
        ?.map((error) => `${error.message} (code ${error.code})`)
        .join("; ");
      throw new CloudflareError(
        describe(
          `${method} ${path} answered ${response.status}: ${reasons || text}`
        ),
        response.status,
        envelope?.errors?.map((error) => error.code) ?? []
      );
    }
    return envelope;
  }

  function queueOf(body: QueueBody): CloudflareQueue {
    return { queueName: body.queue_name, queueId: body.queue_id };
  }

  return {
    async listQueues() {
      const queues: CloudflareQueue[] = [];
      let page = 1;
      let pages = 1;
      do {
        const envelope = await call<QueueBody[]>("GET", `/queues?page=${page}`);
        queues.push(...envelope.result.map(queueOf));
        pages = envelope.result_info?.total_pages ?? 1;
        page += 1;
      } while (page <= pages);
      return queues;
    },

    async createQueue(name) {
      const envelope = await call<QueueBody>("POST", "/queues", {
        json: { queue_name: name },
      });
      return queueOf(envelope.result);
    },

    async listConsumerScripts(queueId) {
      const envelope = await call<ConsumerBody[]>(
        "GET",
        `/queues/${queueId}/consumers`
      );
      return envelope.result.flatMap((consumer) => {
        const script = consumer.script_name ?? consumer.script;
        return script ? [script] : [];
      });
    },

    async attachConsumer(queueId, consumer) {
      await call("POST", `/queues/${queueId}/consumers`, {
        json: {
          type: "worker",
          script_name: consumer.script,
          dead_letter_queue: consumer.deadLetterQueue,
          settings: {
            batch_size: consumer.maxBatchSize,
            max_wait_time_ms: consumer.maxBatchTimeoutMs,
            max_retries: consumer.maxRetries,
          },
        },
      });
    },

    async uploadWorker(upload) {
      const metadata = {
        main_module: upload.file,
        compatibility_date: upload.compatibilityDate,
        compatibility_flags: upload.compatibilityFlags,
        bindings: upload.bindings,
      };
      const form = new FormData();
      form.append(
        "metadata",
        new Blob([JSON.stringify(metadata)], { type: "application/json" })
      );
      form.append(
        upload.file,
        new Blob([upload.source], { type: "application/javascript+module" }),
        upload.file
      );
      await call("PUT", `/workers/scripts/${upload.script}`, { form });
    },

    async setSecret(script, name, value) {
      await call(
        "PUT",
        `/workers/scripts/${script}/secrets`,
        { json: { name, text: value, type: "secret_text" } },
        [value]
      );
    },

    async listEventActions(bucket, queueId) {
      try {
        const envelope = await call<RulesBody>("GET", eventPath(bucket, queueId));
        return envelope.result.rules.map((rule) => rule.actions);
      } catch (cause) {
        if (cause instanceof CloudflareError && cause.codes.includes(NO_EVENT_RULE)) {
          return [];
        }
        throw cause;
      }
    },

    async addEventRule(bucket, queueId, actions) {
      await call("PUT", eventPath(bucket, queueId), {
        json: { rules: [{ actions }] },
      });
    },
  };
}

function eventPath(bucket: string, queueId: string): string {
  return `/event_notifications/r2/${bucket}/configuration/queues/${queueId}`;
}
