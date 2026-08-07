import type { StylesheetDeclaration } from "NextPress/head/stylesheetRegistry";

// Core's own client stylesheets. A URL is a path under public/.
export const CORE_STYLESHEETS: StylesheetDeclaration[] = [
  { name: "globals", location: "client", type: "static", url: "/nextpress/globals.css" },
];
