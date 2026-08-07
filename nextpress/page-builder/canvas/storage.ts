import type { RegionContent } from "NextPress/documents/regions";
import {
  createPage,
  findPageById,
  findPageBySlug,
  updatePageById,
  uniqueSlug,
} from "NextPress/db/queries/pages";
import { slugify } from "NextPress/db/queries/slug";
import type { PageStatus } from "NextPress/db/schema/pages";
import type { DbExecutor } from "NextPress/db/client";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { StyleMap } from "NextPress/documents/styleMap";
import {
  canPublishPage,
  isValidPageSlug,
  PUBLISH_NEEDS_TITLE,
} from "NextPress/guards/pageTypeGuards";

// Its own class so the action can show it to the user instead of logging it as
// an unexpected failure.
export class PublishRuleError extends Error {
  constructor(message: string = PUBLISH_NEEDS_TITLE) {
    super(message);
    this.name = "PublishRuleError";
  }
}

// The builder's view of storage: pages are addressed by id, never by slug,
// which users edit.

export interface PageDocumentData {
  id: number;
  title: string;
  slug: string;
  status: PageStatus;
  pageType: string;
  authorId: string;
  createdAt: Date;
  meta: PageMeta;
  content: RegionContent;
  // Present only on a page that holds a special type.
  specialType?: string;
}

function toDocument(page: {
  id: number;
  title: string;
  slug: string;
  status: PageStatus;
  pageType: string;
  authorId: string;
  createdAt: Date;
  meta: PageMeta;
  content: RegionContent;
  specialType?: string;
}): PageDocumentData {
  return {
    id: page.id,
    title: page.title,
    slug: page.slug,
    status: page.status,
    pageType: page.pageType,
    authorId: page.authorId,
    createdAt: page.createdAt,
    meta: page.meta,
    content: page.content,
    ...(page.specialType !== undefined && { specialType: page.specialType }),
  };
}

export async function readPage(
  id: number
): Promise<PageDocumentData | undefined> {
  const page = await findPageById(id);
  return page ? toDocument(page) : undefined;
}

// For the public route, where a URL carries the slug.
export async function readPageContentBySlug(
  slug: string,
  pageType: string
): Promise<RegionContent | undefined> {
  if (!isValidPageSlug(slug)) return undefined;

  const page = await findPageBySlug(slug, pageType);
  return page?.content;
}

export async function createPageDocument(input: {
  slug: string;
  content: RegionContent;
  title: string;
  // The session user, threaded from the action rather than read here: this
  // layer and the queries beneath it stay free of the request context, so a
  // script or seeder can still write a page.
  authorId: string;
  pageType: string;
  status?: PageStatus;
  meta?: PageMeta;
  styleSettings?: StyleMap;
}, executor?: DbExecutor): Promise<PageDocumentData> {
  const refused = canPublishPage(input);
  if (refused) throw new PublishRuleError(refused);

  return toDocument(await createPage(input, executor));
}

// No `authorId`: fixed at creation, so the type refuses the write. Widening
// this is what a reassignment feature would deliberately do.
export async function updatePageDocument(
  id: number,
  input: {
    content?: RegionContent;
    slug?: string;
    title?: string;
    status?: PageStatus;
    meta?: PageMeta;
    styleSettings?: StyleMap;
  },
  executor?: DbExecutor
): Promise<PageDocumentData | undefined> {
  // Checked against the title this write leaves behind, not the stored one --
  // both can change in the same call.
  const title =
    input.status === "published" && input.title === undefined
      ? (await findPageById(id))?.title
      : input.title;

  const refused = canPublishPage({ ...input, title });
  if (refused) throw new PublishRuleError(refused);

  const page = await updatePageById(id, input, executor);
  return page ? toDocument(page) : undefined;
}

export async function generateSlug(
  title: string,
  pageType: string,
  excludeId?: number
): Promise<string> {
  return uniqueSlug(slugify(title) || "page", pageType, excludeId);
}

export interface SlugAvailability {
  // What would actually be used: the request when free, else the suffixed form.
  resolved: string;
  available: boolean;
}

export async function checkSlug(
  desired: string,
  pageType: string,
  currentId?: number
): Promise<SlugAvailability> {
  if (!isValidPageSlug(desired)) return { resolved: desired, available: false };

  const resolved = await uniqueSlug(desired, pageType, currentId);
  return { resolved, available: resolved === desired };
}
