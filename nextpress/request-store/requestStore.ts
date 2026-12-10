import { AsyncLocalStorage } from "node:async_hooks";
import type { PageStatus } from "NextPress/db/schema/pages";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { TermOptionValues } from "NextPress/registries/types/taxonomies";

// Ambient per-request state, so a loader or an action handler can read who is
// asking and what is rendering without it being threaded through every
// signature. Scoped to a call stack, never to a module: see the globalThis note
// below for why the value must not live there.

// The same shape a resolved user context carries, under the name addons import.
// Declared here rather than re-exported so this module keeps its independence
// from the authorization stack.
export interface RequestUser {
  userId: string;
  role: string;
  caps: Set<string>;
}

export interface RequestContext {
  requestId: string;
  // Absent when signed out.
  user?: RequestUser;
  // Free-form and addon-owned. Key collisions are the addon author's problem;
  // a `blog:` prefix is convention, not enforcement.
  data: Record<string, unknown>;
  // The CDN tags of a public page render, each `name:value`. Absent elsewhere.
  cdnTags?: Set<string>;
}

// What a page render knows on top of the base. The builder simulates it, so a
// never-saved page has no id.
export interface RequestPage {
  id?: number;
  title: string;
  slug: string;
  authorId: string;
  pageType: string;
  status: PageStatus;
  createdAt: Date;
  // The page type of the layout that renders the page. Absent when no layout renders.
  templateName?: string;
  // The special page type the page holds. Absent when it holds none.
  specialType?: string;
  // The page type's declared, visible option values: see pageOptionsFor.
  options: PageMeta;
}

export interface PageRequestContext extends RequestContext {
  page: RequestPage;
}

// A taxonomy archive renders in place of a page, so it has no `page`. The root
// holds no term fields. `taxonomyOptions` are the taxonomy's own settings, on the root
// and on every term. `parents` runs from the top of the tree to the direct parent, and
// is empty for a top-level term.
export type TaxonomyRequestFields =
  | { taxonomyName: string; taxonomySlug: string; taxonomyRoot: true; taxonomyOptions: TermOptionValues }
  | {
      taxonomyName: string;
      taxonomySlug: string;
      taxonomyRoot: false;
      taxonomyOptions: TermOptionValues;
      termId: number;
      termSlug: string;
      termTitle: string;
      termOptions: TermOptionValues;
      parents: { termId: number; termSlug: string; termTitle: string }[];
    };

export type TaxonomyRequestContext = RequestContext & TaxonomyRequestFields;

// The instance is pinned on globalThis because Next evaluates a module once per
// graph with no shared module cache -- same hazard and fix as db/client.ts.
// dist/exports/index.mjs holds its own copy of this module, so without the pin
// an addon reads a different storage and always sees undefined.
//
// Only the instance. Holding the context *value* here mixes sessions: measured
// with three concurrent requests, two read another user's identity.
declare global {
  var __NEXTPRESS_REQUEST__: AsyncLocalStorage<RequestContext> | undefined;
}

const storage = (globalThis.__NEXTPRESS_REQUEST__ ??=
  new AsyncLocalStorage<RequestContext>());

// Host-only, deliberately absent from the exports barrel: an addon opening its
// own scope could forge `user`, and host code trusting it later would believe
// the forgery.
export function runWithRequest<T>(
  context: RequestContext,
  callback: () => T
): T {
  return storage.run(context, callback);
}

// Undefined outside a scope rather than a throw: an element's loadData runs
// both under a wrapped entry point and outside one.
//
// The generic is an unchecked cast -- ask for what the entry point opens. A
// server action asking for PageRequestContext gets `page` undefined.
export function getRequestContext<
  Context extends RequestContext = RequestContext,
>(): Context | undefined {
  return storage.getStore() as Context | undefined;
}
