import {
  buildArchiveFilterContext,
  buildSimulatedFilterContext,
  type CanvasFilterContext,
} from "NextPress/filters/filterContext";
import { getElementInitialData } from "NextPress/page-builder/actions";
import type { ElementDataResult } from "NextPress/page-builder/elements/elementInitialData";
import { getArchiveElementInitialData } from "NextPress/page-builder/elements/actions";
import {
  getArchiveCanvasStylesheetsOn,
  getCanvasStylesheetsOn,
} from "NextPress/page-builder/builder-stylesheets/canvasActions";
import type { SimulatedArchiveContext, SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

// What the canvas needs from its simulated context, bound once for a page or for an
// archive, so no reader asks which of the two it holds.
export interface CanvasSimulation {
  user: SimulatedPageContext["user"];
  // Changes when the simulated context changes.
  key: string;
  filterContext: CanvasFilterContext;
  stylesheetsOn: () => Promise<string[]>;
  elementData: (elementId: string, settings: Record<string, unknown>) => Promise<ElementDataResult>;
}

export function pageSimulation(simulated: SimulatedPageContext): CanvasSimulation {
  // The loader is typed for a Date, and the page may hold text.
  const page = { ...simulated.page, createdAt: new Date(simulated.page.createdAt) };
  const withDate = { ...simulated, page };

  return {
    user: simulated.user,
    key: JSON.stringify(simulated),
    filterContext: buildSimulatedFilterContext(simulated),
    stylesheetsOn: () => getCanvasStylesheetsOn(withDate),
    elementData: (elementId, settings) => getElementInitialData(elementId, settings, withDate),
  };
}

export function archiveSimulation(simulated: SimulatedArchiveContext): CanvasSimulation {
  return {
    user: simulated.user,
    key: JSON.stringify(simulated),
    filterContext: buildArchiveFilterContext(simulated),
    stylesheetsOn: () => getArchiveCanvasStylesheetsOn(simulated),
    elementData: (elementId, settings) => getArchiveElementInitialData(elementId, settings, simulated),
  };
}
