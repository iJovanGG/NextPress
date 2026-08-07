import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { PageRequestContext, RequestContext, TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import { archiveRequestFields } from "NextPress/routing/archiveRequestFields";
import type { ArchiveTarget } from "NextPress/routing/resolveRoute";
import type { SimulatedArchiveContext, SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import { pageOptionsFor } from "NextPress/page-types/pageOptionValues";

// The request that a builder action opens for the simulated page and user.
// requestId and data are minted here -- the client owns neither.
export function simulatedPageRequestContext(simulated: SimulatedPageContext): PageRequestContext {
  const { meta, ...page } = simulated.page;

  return {
    requestId: crypto.randomUUID(),
    data: {},
    page: { ...page, options: pageOptionsFor(page.pageType, meta) },
    ...(simulated.user && {
      user: { ...simulated.user, caps: new Set(simulated.user.caps) },
    }),
  };
}

// The taxonomy root, or the term of the taxonomy. Undefined when the taxonomy is not
// routable or the term is not one of it.
async function simulatedArchiveTarget(archive: NonNullable<SimulatedArchiveContext["archive"]>): Promise<ArchiveTarget | undefined> {
  const taxonomy = nextpressRegistries.taxonomies.getRoutable(archive.taxonomyName);
  if (!taxonomy) return undefined;
  if (archive.termId === undefined) return { taxonomy, parents: [] };

  // Imported here: the database client throws at import without a connection string.
  const { findTerm, listTermParents } = await import("NextPress/db/queries/terms");
  const term = await findTerm(archive.termId);
  if (term?.taxonomy !== taxonomy.name) return undefined;

  return { taxonomy, term, parents: await listTermParents(term) };
}

function bareRequest(user: SimulatedArchiveContext["user"]): RequestContext {
  return {
    requestId: crypto.randomUUID(),
    data: {},
    ...(user && { user: { ...user, caps: new Set(user.caps) } }),
  };
}

// The request that a builder action opens for the simulated archive and user,
// in place of the page request. Undefined when the archive does not resolve.
export async function simulatedArchiveRequestContext(
  simulated: SimulatedArchiveContext
): Promise<TaxonomyRequestContext | undefined> {
  const target = simulated.archive && (await simulatedArchiveTarget(simulated.archive));
  return target ? { ...bareRequest(simulated.user), ...(await archiveRequestFields(target)) } : undefined;
}

// The same, but a bare request for an archive that does not resolve, so an
// element reading the archive sees none.
export async function simulatedArchiveOrBareRequestContext(simulated: SimulatedArchiveContext): Promise<RequestContext> {
  return (await simulatedArchiveRequestContext(simulated)) ?? bareRequest(simulated.user);
}
