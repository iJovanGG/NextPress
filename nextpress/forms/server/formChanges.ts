import { db, type DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { purgeCdnTag } from "NextPress/cdn/cdnTags";
import { purgeAllForms, purgeForms } from "./formCache";
import { resyncFormMails, syncFormMailsOf } from "./formMailTemplates";

export const FORM_INVALIDATE_CHANNEL = "form_invalidate";

// What every instance does for a changed form. The mails go first, so a request never loads
// the new form while the registry still holds the old mails.
async function afterFormsChanged(ids: number[]): Promise<void> {
  try {
    await syncFormMailsOf(ids);
  } finally {
    purgeForms(ids);
  }
}

// The commit is done, so a failed mail update must not fail the write. This instance keeps its old mails.
async function afterFormWritten(id: number): Promise<void> {
  try {
    await afterFormsChanged([id]);
  } catch (error) {
    console.error(`[nextpress] forms: the mails of form ${id} could not be updated`, error);
  }
}

// Runs a write to one form, which gives undefined when no form matched. The effects run
// after the commit, because a purge before it lets a request cache the old form again.
export async function formTransaction<T extends { id: number } | undefined>(
  write: (tx: DbExecutor) => Promise<T>
): Promise<T> {
  const written = await db.transaction(async (tx) => {
    const form = await write(tx);
    if (form) await recordOutboxEvent(tx, FORM_INVALIDATE_CHANNEL, [form.id]);
    return form;
  });
  if (written) {
    await afterFormWritten(written.id);
    await purgeCdnTag("form", String(written.id));
  }
  return written;
}

export async function applyFormInvalidationPayload(payload: unknown): Promise<void> {
  if (!Array.isArray(payload)) {
    console.warn(`[nextpress] form invalidation payload was not a list: ${JSON.stringify(payload)}`);
    return;
  }

  await afterFormsChanged(payload.filter((id): id is number => typeof id === "number"));
}

export async function resyncForms(): Promise<void> {
  purgeAllForms();
  await resyncFormMails();
}
