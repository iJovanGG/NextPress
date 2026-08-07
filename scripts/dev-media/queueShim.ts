// An in-memory stand-in for a Cloudflare queue. It keeps the two behaviours the
// workers rely on: ack() and retry() per message, and a limit on redelivery.

export interface ShimMessage<T> {
  body: T;
  ack(): void;
  retry(): void;
}

export interface ShimBatch<T> {
  messages: ShimMessage<T>[];
}

interface QueueOptions<T> {
  name: string;
  // Redeliveries after the first attempt, as `max_retries` in the wrangler file.
  maxRetries: number;
  handler: (batch: ShimBatch<T>) => Promise<void>;
  retryDelayMs?: number;
  log?: (line: string) => void;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createQueue<T>(options: QueueOptions<T>) {
  const { name, maxRetries, handler, retryDelayMs = 500 } = options;
  const log = options.log ?? console.error;

  // One message at a time, so a retry delay holds the messages behind it.
  let chain: Promise<void> = Promise.resolve();

  async function deliver(body: T): Promise<void> {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let retried = false;
      const message: ShimMessage<T> = {
        body,
        ack: () => {
          retried = false;
        },
        retry: () => {
          retried = true;
        },
      };

      try {
        await handler({ messages: [message] });
      } catch (cause) {
        log(`[dev-media] ${name} handler threw: ${String(cause)}`);
        retried = true;
      }

      if (!retried) return;
      if (attempt < maxRetries) await wait(retryDelayMs);
    }

    log(`[dev-media] ${name} message is dead after ${maxRetries} retries`);
  }

  return {
    // Resolves once the message is queued, as a Cloudflare producer does.
    async send(body: T): Promise<void> {
      chain = chain.then(() => deliver(body));
    },
    idle(): Promise<void> {
      return chain;
    },
  };
}
