"use client";

import dynamic from "next/dynamic";
import type { FunctionComponent } from "react";
import type { HtmlControlConfig } from "../types";

// Loaded on first use, so a form without a code control never downloads CodeMirror.
// Client only: the editor measures the DOM as it mounts.
const HtmlControlLoader = /* @__PURE__ */ dynamic(() => import("./HtmlControl"), { ssr: false }) as FunctionComponent<HtmlControlConfig>;

export default HtmlControlLoader;
