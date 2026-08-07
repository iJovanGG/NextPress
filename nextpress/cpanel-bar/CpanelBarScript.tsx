"use client";

import { useSyncExternalStore } from "react";

// The value never changes, so nothing subscribes. The server render and the hydration
// render read the server snapshot, every later browser render reads the browser one.
const noSubscription = () => () => {};
const serverSnapshot = () => true;
const browserSnapshot = () => false;

// React refuses to create a <script> in a browser render, such as the in-place 404. The server
// HTML already ran it, so the browser render leaves it out.
export default function CpanelBarScript({ code }: { code: string }) {
  const matchesServerHtml = useSyncExternalStore(noSubscription, browserSnapshot, serverSnapshot);
  if (!matchesServerHtml) return null;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
