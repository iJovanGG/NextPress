import { LRUCache } from "lru-cache";
import { findMailTemplate } from "NextPress/db/queries/mailTemplates";
import { resolveMailTemplate } from "./resolveMailTemplate";
import type { ResolvedMailTemplate } from "./types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

const TTL_MS = 60_000;
const MAX_ENTRIES = 500;

// Boxed because lru-cache cannot store a bare null, and "not found" is cached
// like any other answer.
export interface MailTemplateEntry {
  value: ResolvedMailTemplate | null;
}

const store = (nextpressCaches.mailTemplates ??= new LRUCache<string, MailTemplateEntry>({
  max: MAX_ENTRIES,
  ttl: TTL_MS,
  ttlAutopurge: true,
  // The registry decides what exists: a name no active owner declares is not
  // found, even when an edited copy of it is still stored.
  fetchMethod: async (name) => {
    const declaration = nextpressRegistries.mail.get(name);
    if (!declaration) return { value: null };

    return {
      value: resolveMailTemplate(declaration, await findMailTemplate(name)),
    };
  },
}));

export async function getMailTemplate(
  name: string
): Promise<ResolvedMailTemplate | undefined> {
  // Only undefined when a fetch is aborted, which nothing here does.
  const entry = (await store.fetch(name))!;
  return entry.value ?? undefined;
}

export function setMailTemplate(name: string, value: ResolvedMailTemplate): void {
  store.set(name, { value });
}

export function purgeMailTemplates(names: string[]): void {
  for (const name of names) store.delete(name);
}

export function clearMailTemplates(): void {
  store.clear();
}
