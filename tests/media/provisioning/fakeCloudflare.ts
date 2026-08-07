// An in-memory Cloudflare account behind a fetch. It records every call, so a
// test can state what the app did to the account and in which order.

export interface FakeScript {
  metadata: Record<string, unknown>;
  parts: Map<string, { type: string; text: string }>;
}

export interface FakeConsumer {
  type: string;
  script_name: string;
  dead_letter_queue?: string;
  settings: Record<string, unknown>;
}

export interface FakeCloudflare {
  fetch: typeof fetch;
  calls: string[];
  queues: Map<string, string>;
  scripts: Map<string, FakeScript>;
  // Secrets of a script, by name.
  secrets: Map<string, Map<string, string>>;
  // Consumers of a queue, by queue id.
  consumers: Map<string, FakeConsumer[]>;
  // The actions of each event rule, by "bucket/queue id".
  rules: Map<string, string[][]>;
  // Makes the next call whose "METHOD /path" starts with this text fail.
  failOn(call: string, message?: string): void;
}

export function createFakeCloudflare(
  options: { accountId: string; queuesPerPage?: number } = {
    accountId: "acct",
  }
): FakeCloudflare {
  const calls: string[] = [];
  const queues = new Map<string, string>();
  const scripts = new Map<string, FakeScript>();
  const secrets = new Map<string, Map<string, string>>();
  const consumers = new Map<string, FakeConsumer[]>();
  const rules = new Map<string, string[][]>();
  const failures = new Map<string, string>();
  const perPage = options.queuesPerPage ?? 100;
  const base = `/client/v4/accounts/${options.accountId}`;

  function reply(result: unknown, extra: object = {}): Response {
    return Response.json({ success: true, errors: [], result, ...extra });
  }

  function fail(message: string, status = 400): Response {
    return Response.json(
      { success: false, errors: [{ code: 1000, message }], result: null },
      { status }
    );
  }

  const fake: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const path = url.pathname.slice(base.length);
    // Queue ids are read as `id-<name>`, which keeps the log readable.
    const call = `${method} ${path}`;
    calls.push(call);

    for (const [prefix, message] of failures) {
      if (call.startsWith(prefix)) {
        failures.delete(prefix);
        return fail(message, 500);
      }
    }

    if (method === "GET" && path === "/queues") {
      const page = Number(url.searchParams.get("page") ?? 1);
      const all = [...queues].map(([queue_name, queue_id]) => ({
        queue_name,
        queue_id,
      }));
      const slice = all.slice((page - 1) * perPage, page * perPage);
      return reply(slice, {
        result_info: {
          page,
          per_page: perPage,
          total_pages: Math.max(1, Math.ceil(all.length / perPage)),
        },
      });
    }

    if (method === "POST" && path === "/queues") {
      const { queue_name } = JSON.parse(String(init?.body));
      if (queues.has(queue_name)) return fail("queue already exists");
      const queue_id = `id-${queue_name}`;
      queues.set(queue_name, queue_id);
      return reply({ queue_name, queue_id });
    }

    const consumerRoute = path.match(/^\/queues\/([^/]+)\/consumers$/);
    if (consumerRoute) {
      const queueId = consumerRoute[1]!;
      if (method === "GET") {
        return reply(
          (consumers.get(queueId) ?? []).map((consumer, index) => ({
            ...consumer,
            consumer_id: `consumer-${index}`,
          }))
        );
      }
      if (method === "POST") {
        const consumer = JSON.parse(String(init?.body)) as FakeConsumer;
        if (!scripts.has(consumer.script_name)) {
          return fail("the script does not exist");
        }
        consumers.set(queueId, [...(consumers.get(queueId) ?? []), consumer]);
        return reply({ consumer_id: "consumer-new", ...consumer });
      }
    }

    const scriptRoute = path.match(/^\/workers\/scripts\/([^/]+)$/);
    if (scriptRoute && method === "PUT") {
      const form = init?.body as FormData;
      const metadata = JSON.parse(await (form.get("metadata") as Blob).text());
      const parts = new Map<string, { type: string; text: string }>();
      for (const [name, value] of form.entries()) {
        if (name === "metadata") continue;
        const blob = value as Blob;
        parts.set(name, { type: blob.type, text: await blob.text() });
      }
      scripts.set(scriptRoute[1]!, { metadata, parts });
      return reply({ id: scriptRoute[1] });
    }

    const secretRoute = path.match(/^\/workers\/scripts\/([^/]+)\/secrets$/);
    if (secretRoute && method === "PUT") {
      const script = secretRoute[1]!;
      if (!scripts.has(script)) return fail("the script does not exist");
      const { name, text, type } = JSON.parse(String(init?.body));
      if (type !== "secret_text") return fail(`bad type ${type}`);
      const held = secrets.get(script) ?? new Map<string, string>();
      held.set(name, text);
      secrets.set(script, held);
      return reply({ name, type });
    }

    const ruleRoute = path.match(
      /^\/event_notifications\/r2\/([^/]+)\/configuration\/queues\/([^/]+)$/
    );
    if (ruleRoute) {
      const key = `${ruleRoute[1]}/${ruleRoute[2]}`;
      if (method === "GET") {
        const held = rules.get(key);
        if (!held) {
          return Response.json(
            {
              success: false,
              errors: [{ code: 11015, message: "no event notification rule" }],
              result: null,
            },
            { status: 404 }
          );
        }
        return reply({
          bucketName: ruleRoute[1],
          queueId: ruleRoute[2],
          rules: held.map((actions) => ({ prefix: "", suffix: "", actions })),
        });
      }
      if (method === "PUT") {
        const body = JSON.parse(String(init?.body)) as {
          rules: { actions: string[] }[];
        };
        rules.set(key, [
          ...(rules.get(key) ?? []),
          ...body.rules.map((rule) => rule.actions),
        ]);
        return reply({});
      }
    }

    return fail(`no route for ${call}`, 404);
  };

  return {
    fetch: fake,
    calls,
    queues,
    scripts,
    secrets,
    consumers,
    rules,
    failOn: (call, message = "boom") => failures.set(call, message),
  };
}
