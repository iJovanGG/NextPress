"use server";

import { simulatedArchiveOrBareRequestContext } from "NextPress/page-builder/builder-stylesheets/simulatedRequest";
import type { SimulatedArchiveContext } from "NextPress/page-builder/types/simulatedContext";
import { elementInitialData, type ElementDataResult } from "./elementInitialData";

export async function getArchiveElementInitialData(
  elementId: string,
  settings: Record<string, unknown>,
  simulated: SimulatedArchiveContext
): Promise<ElementDataResult> {
  return elementInitialData(elementId, settings, simulated.user?.userId, () =>
    simulatedArchiveOrBareRequestContext(simulated)
  );
}
