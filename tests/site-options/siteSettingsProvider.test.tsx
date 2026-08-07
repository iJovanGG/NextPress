// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useBotDetectionSiteKey } from "NextPress/forms/client/BotDetectionContext";
import { DEFAULT_SITE_DATE_SETTINGS } from "NextPress/helpers/siteDateFormat";
import { SiteSettingsProvider, useSiteDateSettings } from "NextPress/site-options/SiteSettingsProvider";

afterEach(cleanup);

function Probe() {
  const dateSettings = useSiteDateSettings();
  const siteKey = useBotDetectionSiteKey();
  return <p>{`${dateSettings.dateFormat}|${siteKey ?? "none"}`}</p>;
}

const DATE_SETTINGS = DEFAULT_SITE_DATE_SETTINGS;

test("the provider gives the date settings and the bot detection site key to its children", () => {
  const { container } = render(
    <SiteSettingsProvider dateSettings={DATE_SETTINGS} botDetectionSiteKey="site-key">
      <Probe />
    </SiteSettingsProvider>,
  );

  expect(container.textContent).toBe("DD/MM/YYYY|site-key");
});

test("without a site key, bot detection has no key and the date settings still work", () => {
  const { container } = render(
    <SiteSettingsProvider dateSettings={DATE_SETTINGS}>
      <Probe />
    </SiteSettingsProvider>,
  );

  expect(container.textContent).toBe("DD/MM/YYYY|none");
});
