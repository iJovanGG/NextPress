"use client";

import dynamic from "next/dynamic";
import type { FunctionComponent } from "react";
import type { CssControlConfig } from "../types";

// Loaded on first use, so a form without a code control never downloads CodeMirror.
// Client only: the editor measures the DOM as it mounts.
const CssControlLoader = /* @__PURE__ */ dynamic(() => import("./CssControl"), { ssr: false }) as FunctionComponent<CssControlConfig>;

export default CssControlLoader;
