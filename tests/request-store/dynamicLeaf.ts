import { getRequestContext } from "NextPress/request-store/requestStore";

// Imported dynamically by the fan-out test, mirroring how a loadData source is
// reached: the registry imports it by path, so it never joins the static graph.
export async function readRequestId(): Promise<string | undefined> {
  return getRequestContext()?.requestId;
}
