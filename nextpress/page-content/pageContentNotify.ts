import { db, type DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { purgePageContent } from "./pageContentCache";

export const PAGE_CONTENT_INVALIDATE_CHANNEL = "page_content_invalidate";

// Every write to pages or templates that a render reads goes through here. The purge runs after
// the commit, because a purge before it lets a request cache the old content again.
export async function pageContentTransaction<T>(write: (tx: DbExecutor) => Promise<T>): Promise<T> {
  const written = await db.transaction(async (tx) => {
    const result = await write(tx);
    await recordOutboxEvent(tx, PAGE_CONTENT_INVALIDATE_CHANNEL, null);
    return result;
  });
  purgePageContent();
  return written;
}
