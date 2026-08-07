import { canCurrentUserUseBuilder } from "NextPress/guards/pageGuards";
import { canCurrentUserListUsers } from "NextPress/guards/userGuards";
import { loadInitialData, type LoadDataContext } from "NextPress/page-builder/registry/dataLoader";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import { runWithRequest, type RequestContext } from "NextPress/request-store/requestStore";
import { coreElementData } from "./coreElementData";

// What the canvas gets for an element's data. A loader that throws is a failure
// the canvas shows, not an error the action throws. The message is left out in production.
export type ElementDataResult =
  | { failed: false; data: unknown }
  | { failed: true; message: string | undefined };

// The id carries its owner, so this cannot reach another plugin's element.
function loaderOf(elementId: string): CoreDataLoader | undefined {
  const coreLoader = coreElementData[elementId];
  if (coreLoader) return coreLoader;

  const loadData = nextpressRegistries.elements.get(elementId)?.loadData;
  if (!loadData) return undefined;

  return (context) => loadInitialData(loadData, context);
}

// Not a server action: the two action files call it with the request they open.
export async function elementInitialData(
  elementId: string,
  settings: Record<string, unknown>,
  simulatedUserId: string | undefined,
  openContext: () => Promise<RequestContext>
): Promise<ElementDataResult> {
  const loader = loaderOf(elementId);
  if (!loader) return { failed: false, data: undefined };

  // Loud on a missing session, per BACKLOG.md: the guard reports a signed-out
  // caller and an unauthorised one alike, so the throw stays at the call site.
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  // A real user id exposes that user's private data to the loader, so the
  // caller must be allowed to see users.
  if (simulatedUserId && !(await canCurrentUserListUsers())) {
    throw new Error("[nextpress] not authorised");
  }

  // The payload is trusted, like the page: the real session is checked above,
  // and the host never reads request.user back for an authorization decision.
  const request = await openContext();
  const loaderContext: LoadDataContext = { settings, params: {}, searchParams: {}, documentContext: "builder" };

  try {
    const data = await runWithRequest(request, () => loader(loaderContext));
    return { failed: false, data };
  } catch (error) {
    console.error(`[nextpress] element "${elementId}" data loader threw:`, error);
    return { failed: true, message: failureMessage(error) };
  }
}

function failureMessage(error: unknown): string | undefined {
  if (process.env.NODE_ENV === "production") return undefined;
  return error instanceof Error ? error.message : String(error);
}
