import { cache } from "react";
import type { RequestContext } from "NextPress/request-store/requestStore";
import { currentRequestUser } from "NextPress/request-store/requestUser";

// The context the cpanel layouts give to getStylesheets and getMetaTags. One
// per request, so both layouts' processes see the same request id and data.
export const cpanelRequestContext = cache(
  async (): Promise<RequestContext> => ({
    requestId: crypto.randomUUID(),
    user: await currentRequestUser(),
    data: {},
  })
);
