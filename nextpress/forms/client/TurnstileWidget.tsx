"use client";

import { useEffect, useRef } from "react";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// One script tag for the page, however many forms show a widget.
// A script that failed is replaced by a new one, so a new widget tries to load it again.
function runWhenScriptReady(callback: (api: TurnstileApi) => void, onError: () => void): () => void {
  if (window.turnstile) {
    callback(window.turnstile);
    return () => {};
  }

  const script = loadingScript() ?? appendScript();

  const onLoad = () => window.turnstile && callback(window.turnstile);
  const onFail = () => onError();
  script.addEventListener("load", onLoad);
  script.addEventListener("error", onFail);
  return () => {
    script.removeEventListener("load", onLoad);
    script.removeEventListener("error", onFail);
  };
}

function loadingScript(): HTMLScriptElement | undefined {
  const script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_URL}"]`);
  if (!script) return undefined;
  if (!script.dataset.failed) return script;

  script.remove();
  return undefined;
}

function appendScript(): HTMLScriptElement {
  const script = document.createElement("script");
  script.src = SCRIPT_URL;
  script.async = true;
  script.addEventListener("error", () => (script.dataset.failed = "1"));
  document.head.appendChild(script);
  return script;
}

// `execute` is not here: the form never starts the challenge itself, so it would never get a token.
export type TurnstileAppearance = "always" | "interaction-only";

interface TurnstileWidgetProps {
  siteKey: string;
  // `always` shows the widget at once. `interaction-only` shows it only when the visitor must act.
  appearance?: TurnstileAppearance;
  // Gets a token, or undefined when the token expires or the widget fails.
  onToken: (token: string | undefined) => void;
  // The Cloudflare script did not load, for example because a blocker stopped it.
  onScriptError: () => void;
  // The widget itself reports an error, for example a network error or an unsupported browser.
  onWidgetError: () => void;
}

// Renders the Cloudflare widget. To get a new token, mount a new widget with another `key`.
export default function TurnstileWidget({
  siteKey,
  appearance = "interaction-only",
  onToken,
  onScriptError,
  onWidgetError,
}: TurnstileWidgetProps) {
  const container = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  const onScriptErrorRef = useRef(onScriptError);
  const onWidgetErrorRef = useRef(onWidgetError);

  useEffect(() => {
    onTokenRef.current = onToken;
    onScriptErrorRef.current = onScriptError;
    onWidgetErrorRef.current = onWidgetError;
  });

  useEffect(() => {
    let widgetId: string | undefined;
    let api: TurnstileApi | undefined;

    const stopWaiting = runWhenScriptReady(
      (ready) => {
        if (!container.current) return;
        api = ready;
        widgetId = ready.render(container.current, {
          sitekey: siteKey,
          theme: "auto",
          size: "flexible",
          appearance,
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(undefined),
          "error-callback": () => onWidgetErrorRef.current(),
        });
      },
      () => onScriptErrorRef.current(),
    );

    return () => {
      stopWaiting();
      if (api && widgetId !== undefined) api.remove(widgetId);
    };
  }, [siteKey, appearance]);

  return <div ref={container} className="np-form__bot-detection" />;
}
