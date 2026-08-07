import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import Form from "next/form";
import Script from "next/script";
import ClientSlot from "./ClientSlot";
import { clientBundle } from "NextPress/addon-runtime/slot/clientBundles";

// Publishes what a plugin's server bundle cannot obtain for itself.
//
// This module is in the RSC graph, so importing a "use client" module here
// yields React's client *reference* -- the value carrying the boundary -- and
// `react` here is the react-server build the RSC renderer is actually driving.
// A plugin bundle, loaded by a raw import(), resolves neither: no bundler
// compiles it, so it gets no reference, and bare "react" resolves without the
// react-server condition to the client build.
//
// Must run before any plugin server element renders. The SSR builds those
// elements resolve against are loaded at activation, not here.
export function bootstrapClientSlot() {
  globalThis.__NEXTPRESS_CLIENT_SLOT__ = ClientSlot;
  globalThis.__REACT_SERVER__ = React;
  globalThis.__NEXTPRESS_CLIENT_BUNDLE__ = clientBundle;
  // Keep in step with HOST_CLIENT_COMPONENTS in scripts/lib/bootstrapped-globals.mjs.
  globalThis.__NEXTPRESS_HOST_CLIENT_REFS__ = {
    "next/link": Link,
    "next/image": Image,
    "next/form": Form,
    "next/script": Script,
  };
}
