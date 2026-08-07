"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { BotDetectionProvider } from "NextPress/forms/client/BotDetectionContext";
import {
  DEFAULT_SITE_DATE_SETTINGS,
  browserTimeZone,
  formatDateTimeWith,
  formatDateWith,
  formatTimeWith,
  type DateInput,
  type SiteDateSettings,
} from "NextPress/helpers/siteDateFormat";

// On globalThis because an addon's browser bundle holds its own copy of this
// module, and a second context would never see the host's provider.
declare global {
  var __NEXTPRESS_DATE_CONTEXT__: ReturnType<typeof createContext<SiteDateSettings>> | undefined;
}

const SiteDateContext = (globalThis.__NEXTPRESS_DATE_CONTEXT__ ??= createContext(DEFAULT_SITE_DATE_SETTINGS));

interface SiteSettingsProviderProps {
  dateSettings: SiteDateSettings;
  // The public Turnstile site key. Without it, bot detection is off for the whole site.
  botDetectionSiteKey?: string;
  children: ReactNode;
}

export function SiteSettingsProvider({ dateSettings, botDetectionSiteKey, children }: SiteSettingsProviderProps) {
  return (
    <SiteDateContext.Provider value={dateSettings}>
      <BotDetectionProvider siteKey={botDetectionSiteKey}>{children}</BotDetectionProvider>
    </SiteDateContext.Provider>
  );
}

export function useSiteDateSettings(): SiteDateSettings {
  return useContext(SiteDateContext);
}

type Formatter = (value: DateInput) => string;

export interface SiteDateFormatters {
  // The site time zone: the same text on the server render and in the browser.
  formatSiteDate: Formatter;
  formatSiteTime: Formatter;
  formatSiteDateTime: Formatter;
  // The time zone of the browser. During the server render the browser is not
  // known, so these give the site time zone: call them in an effect or a handler.
  formatToLocalDate: Formatter;
  formatToLocalTime: Formatter;
  formatToLocalDateTime: Formatter;
}

// Without a provider above it, the hook uses the defaults.
export function useSiteDateFormat(): SiteDateFormatters {
  const settings = useSiteDateSettings();
  // Stable between renders, so an effect can list them.
  return useMemo(() => {
    const local = () => browserTimeZone(settings);
    return {
      formatSiteDate: (value) => formatDateWith(settings, value),
      formatSiteTime: (value) => formatTimeWith(settings, value),
      formatSiteDateTime: (value) => formatDateTimeWith(settings, value),
      formatToLocalDate: (value) => formatDateWith(settings, value, local()),
      formatToLocalTime: (value) => formatTimeWith(settings, value, local()),
      formatToLocalDateTime: (value) => formatDateTimeWith(settings, value, local()),
    };
  }, [settings]);
}
