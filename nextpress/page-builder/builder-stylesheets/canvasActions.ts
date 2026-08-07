"use server";

import { canCurrentUserUseBuilder } from "NextPress/guards/pageGuards";
import type { SimulatedArchiveContext, SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import { conditionalStylesheetsOnPage, conditionalStylesheetsOnArchive } from "./canvasStylesheets";
import { originalStylesheets, type OriginalStylesheet } from "./originalStylesheets";
import { simulatedArchiveRequestContext, simulatedPageRequestContext } from "./simulatedRequest";

async function throwIfCantUseBuilder(): Promise<void> {
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }
}

// The names of the conditional client stylesheets that are on for the user that
// the Context modal simulates. A process gets the context as its parameter only,
// so no request scope opens.
export async function getCanvasStylesheetsOn(simulated: SimulatedPageContext): Promise<string[]> {
  // The caller's own session, not the simulated user.
  await throwIfCantUseBuilder();
  return conditionalStylesheetsOnPage(simulatedPageRequestContext(simulated));
}

// An archive that does not resolve has no request, so no conditional stylesheet is on.
export async function getArchiveCanvasStylesheetsOn(simulated: SimulatedArchiveContext): Promise<string[]> {
  await throwIfCantUseBuilder();
  const request = await simulatedArchiveRequestContext(simulated);
  return request ? conditionalStylesheetsOnArchive(request) : [];
}

// The page stylesheets as the author wrote them, for the assistant.
export async function getOriginalStylesheets(pageType: string): Promise<OriginalStylesheet[]> {
  await throwIfCantUseBuilder();
  return originalStylesheets(pageType);
}
