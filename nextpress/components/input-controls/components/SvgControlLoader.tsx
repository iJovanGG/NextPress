"use client";

import dynamic from "next/dynamic";
import type { FunctionComponent } from "react";
import type { SvgControlConfig } from "../types";

// Loaded on first use, so a form without a code control never downloads CodeMirror.
// Client only: the editor measures the DOM as it mounts.
const SvgControlLoader = /* @__PURE__ */ dynamic(() => import("./SvgControl"), { ssr: false }) as FunctionComponent<SvgControlConfig>;

export default SvgControlLoader;
