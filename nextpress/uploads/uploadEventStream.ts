// Proxies and tunnels reap a connection that says nothing. A comment frame is
// ignored by EventSource and costs two bytes.
const HEARTBEAT_MS = 15_000;

export type SendEvent = (event: string, data: unknown) => void;

// A path you may not reach should not confirm it exists.
export function refuse(): Response {
  return Response.json({ error: "not found" }, { status: 404 });
}

function frame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// An SSE response that stays open until every watcher is done or the client leaves.
export function uploadEventStream(request: Request, watchers: ((send: SendEvent) => Promise<void>)[]): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;

      const write = (chunk: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The client went away between the check and the enqueue.
          open = false;
        }
      };

      const heartbeat = setInterval(() => write(": ping\n\n"), HEARTBEAT_MS);

      const close = () => {
        if (!open) return;
        open = false;
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Already closed by the abort below.
        }
      };

      // A navigated-away page leaves the waits running otherwise, each holding
      // its entry until the queue's ttl expires.
      request.signal.addEventListener("abort", close);

      const send: SendEvent = (event, data) => write(frame(event, data));
      void Promise.all(watchers.map((watcher) => watcher(send))).finally(close);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Nginx buffers a streamed response into uselessness without this.
      "X-Accel-Buffering": "no",
    },
  });
}
