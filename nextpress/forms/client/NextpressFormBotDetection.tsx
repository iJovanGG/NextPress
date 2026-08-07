"use client";

import { useLayoutEffect } from "react";
import { useBotDetectionSiteKey } from "./BotDetectionContext";
import { useFormInternals } from "./NextpressFormContext";
import TurnstileWidget, { type TurnstileAppearance } from "./TurnstileWidget";

// The bot detection widget. Put it before the submit button. A form with no widget sends no token.
// It shows nothing without the site keys.
export default function NextpressFormBotDetection({ appearance }: { appearance?: TurnstileAppearance }) {
  const siteKey = useBotDetectionSiteKey();
  const { botDetectionWidget } = useFormInternals();
  const shown = siteKey !== undefined && !botDetectionWidget.inert;
  const { register } = botDetectionWidget;

  useLayoutEffect(() => (shown ? register() : undefined), [shown, register]);

  if (!shown) return null;
  return (
    <TurnstileWidget
      key={`np-bot-detection-${botDetectionWidget.run}`}
      siteKey={siteKey}
      appearance={appearance}
      onToken={botDetectionWidget.onToken}
      onScriptError={botDetectionWidget.onScriptError}
      onWidgetError={botDetectionWidget.onWidgetError}
    />
  );
}
