import type { SelectOption } from "NextPress/components/input-controls/types";
import { CORE_ARCHIVE } from "NextPress/registries/types/templates";
import type { SimulatedArchiveContext } from "NextPress/page-builder/types/simulatedContext";

export interface ArchiveTaxonomyChoice {
  name: string;
  label: string;
}

// What the Simulated context modal chooses for an archive: a taxonomy, and a term of it
// or none for its root.
export interface ArchiveChoice {
  taxonomyName: string;
  term?: ArchiveTermChoice;
}

// A term as the Term select lists it. `depth` is 0 at the top level.
export interface ArchiveTermChoice extends SelectOption {
  depth: number;
}

// The taxonomy an archive editor starts on: its own, or for the core archive the
// first routable one. Undefined when there is none.
export function defaultArchiveTaxonomy(editedName: string, taxonomies: ArchiveTaxonomyChoice[]): string | undefined {
  return editedName === CORE_ARCHIVE ? taxonomies[0]?.name : editedName;
}

// The wire form of the archive context the canvas renders with.
export function simulatedArchive(
  choice: ArchiveChoice | undefined,
  user: SimulatedArchiveContext["user"]
): SimulatedArchiveContext {
  return {
    archive: choice
      ? { taxonomyName: choice.taxonomyName, ...(choice.term && { termId: Number(choice.term.value) }) }
      : null,
    user,
  };
}
