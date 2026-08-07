import type { RequestPage, RequestUser } from "NextPress/request-store/requestStore";
import type { PageMeta } from "NextPress/registries/types/pageTypes";

// The wire form of PageRequestContext, for an entry point with no request of its
// own to read one from. requestId and data are the server's to mint, and caps is
// an array because the builder keys its effects on JSON.stringify, which writes
// a Set as {}. The page carries its meta rather than its options: the registry
// that filters them is server state.
export interface SimulatedPageContext {
  page: Omit<RequestPage, "options"> & { meta: PageMeta };
  // Absent simulates a signed-out request. The caller's own session still gates
  // the action that opens this.
  user?: SimulatedUser;
}

type SimulatedUser = Omit<RequestUser, "caps"> & { caps: string[] };

// The wire form of TaxonomyRequestContext, for an archive layout editor. It has
// no page. The server reads the taxonomy, the term and its parents from the ids.
export interface SimulatedArchiveContext {
  // The taxonomy root when `termId` is absent. Null while no routable taxonomy exists to simulate.
  archive: { taxonomyName: string; termId?: number } | null;
  user?: SimulatedUser;
}
