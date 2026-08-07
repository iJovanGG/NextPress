import { loadAddonFunction } from "NextPress/addon-runtime/loadAddonFunction";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { ensureNavigationGlobal } from "NextPress/server-actions/navigationErrors";

type ServerActionHandler = (...args: unknown[]) => unknown;

// What the stub in a serverOnly build calls: the action runs in this process, inside the
// render's request. The handler loads as the endpoint loads it, so both share one module.
export async function callServerActionOnServer(id: string, args: unknown[]): Promise<unknown> {
  const action = nextpressRegistries.serverActions.get(id);
  if (!action) throw new Error(`NextPress: no server action has the ID "${id}".`);

  ensureNavigationGlobal();
  const handler = await loadAddonFunction<ServerActionHandler>(action.handler);
  return handler(...args);
}
