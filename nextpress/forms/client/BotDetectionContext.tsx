"use client";

import { createContext, useContext, type ReactNode } from "react";

// On globalThis because an addon's browser bundle holds its own copy of this
// module, and a second context would never see the host's provider.
declare global {
  var __NEXTPRESS_BOT_DETECTION_CONTEXT__: ReturnType<typeof createContext<string | undefined>> | undefined;
}

const BotDetectionContext = (globalThis.__NEXTPRESS_BOT_DETECTION_CONTEXT__ ??= createContext<string | undefined>(undefined));

// The site key is public. Without it, bot detection is off for the whole site.
export function BotDetectionProvider({ siteKey, children }: { siteKey: string | undefined; children: ReactNode }) {
  return <BotDetectionContext.Provider value={siteKey}>{children}</BotDetectionContext.Provider>;
}

export function useBotDetectionSiteKey(): string | undefined {
  return useContext(BotDetectionContext);
}
