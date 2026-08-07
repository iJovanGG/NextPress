import type { LRUCache } from "lru-cache";
import type { MenuCacheState } from "NextPress/menus/menuCache";
import type { SiteOptionEntry } from "NextPress/site-options/siteOptionsCache";
import type { CachedSession } from "NextPress/authentication/sessionCache";
import type { MailTemplateEntry } from "NextPress/mail/mailCache";
import type { PendingConfirmation } from "NextPress/uploads/uploadConfirmationCache";
import type { PageContentCacheState } from "NextPress/page-content/pageContentCache";
import type { FormCacheState } from "NextPress/forms/server/formCache";

// Every in-process cache, one slot each, created by its own module on first
// use. Types only here, so importing this pulls in no cache and no database.
export interface NextpressCaches {
  menus?: MenuCacheState;
  siteOptions?: LRUCache<string, SiteOptionEntry>;
  sessions?: LRUCache<string, CachedSession>;
  mailTemplates?: LRUCache<string, MailTemplateEntry>;
  uploadConfirmations?: LRUCache<string, PendingConfirmation>;
  pageContent?: PageContentCacheState;
  forms?: FormCacheState;
}

// On globalThis because Next evaluates a module once per graph (instrumentation,
// RSC, SSR, route handlers) with no shared module cache.
declare global {
  var __NEXTPRESS_CACHES__: NextpressCaches | undefined;
}

export const nextpressCaches = (globalThis.__NEXTPRESS_CACHES__ ??= {});
