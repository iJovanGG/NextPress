import type { PageStatus } from "NextPress/db/schema/pages";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { PageRequestContext } from "NextPress/request-store/requestStore";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

// What a filter expression can read, as plain JSON: `caps` is an array and `createdAt` an ISO string.
export interface FilterContext {
  page: {
    id?: number;
    title: string;
    slug: string;
    authorId: string;
    pageType: string;
    status: PageStatus;
    createdAt: string;
    templateName?: string;
    specialType?: string;
    options: PageMeta;
  };
  user?: { userId: string; role: string; caps: string[] };
}

function filterUser(user: { userId: string; role: string; caps: Iterable<string> }): FilterContext["user"] {
  return { userId: user.userId, role: user.role, caps: [...user.caps] };
}

function optionalPageFields(page: { templateName?: string; specialType?: string }) {
  return {
    ...(page.templateName !== undefined && { templateName: page.templateName }),
    ...(page.specialType !== undefined && { specialType: page.specialType }),
  };
}

export function buildSimulatedFilterContext(simulated: SimulatedPageContext): FilterContext {
  const { page, user } = simulated;

  return {
    page: {
      id: page.id,
      title: page.title,
      slug: page.slug,
      authorId: page.authorId,
      pageType: page.pageType,
      status: page.status,
      createdAt: new Date(page.createdAt).toISOString(),
      ...optionalPageFields(page),
      options: page.meta,
    },
    ...(user && { user: filterUser(user) }),
  };
}

// An archive has no page, so a filter on it reads the user only.
export type ArchiveFilterContext = Pick<FilterContext, "user">;

// Takes the request or the simulated archive: both hold the user.
export function buildArchiveFilterContext(source: {
  user?: { userId: string; role: string; caps: Iterable<string> };
}): ArchiveFilterContext {
  return source.user ? { user: filterUser(source.user) } : {};
}

// What the canvas and the filter modal read.
export type CanvasFilterContext = FilterContext | ArchiveFilterContext;

export function buildFilterContext(request: PageRequestContext): FilterContext {
  const { page, user } = request;

  return {
    page: {
      id: page.id,
      title: page.title,
      slug: page.slug,
      authorId: page.authorId,
      pageType: page.pageType,
      status: page.status,
      createdAt: page.createdAt.toISOString(),
      ...optionalPageFields(page),
      options: page.options,
    },
    ...(user && { user: filterUser(user) }),
  };
}
