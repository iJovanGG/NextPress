import type { PageStatus } from "NextPress/db/schema/pages";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

// A page the template editor's Simulated context modal can choose. Apart from the
// actions file so that the browser can read the page size: a server action file exports only functions.
export interface TemplatePage {
  id: number;
  title: string;
  pageType: string;
  status: PageStatus;
}

export const SIMULATION_PAGES_PER_PAGE = 20;

// A stored page as the simulated page, so it always has an id.
export type SimulatedTemplatePage = SimulatedPageContext["page"] & { id: number };

interface SimulatedPageSource {
  id?: number;
  title: string;
  slug: string;
  authorId: string;
  pageType: string;
  status: PageStatus;
  createdAt: Date;
  meta: PageMeta;
  templateName?: string;
  specialType?: string;
}

// The page part of a simulated context, for the builder's own page and for a stored page.
// An optional field that is undefined is left out.
export function simulatedPage(source: SimulatedPageSource): SimulatedPageContext["page"] {
  return {
    id: source.id,
    title: source.title,
    slug: source.slug,
    authorId: source.authorId,
    pageType: source.pageType,
    status: source.status,
    createdAt: source.createdAt,
    meta: source.meta,
    ...(source.templateName !== undefined && { templateName: source.templateName }),
    ...(source.specialType !== undefined && { specialType: source.specialType }),
  };
}
