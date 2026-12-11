// Drizzle needs one object holding every table, both for the typed query API
// and for drizzle-kit to see the full schema when generating migrations. New
// tables get re-exported here.
export * from "./addons";
export * from "./auth";
export * from "./cdnPurgeActions";
export * from "./fileUploads";
export * from "./forms";
export * from "./formSubmissions";
export * from "./mailTemplates";
export * from "./media";
export * from "./menus";
export * from "./outboxEvents";
export * from "./pageElementRolePermissions";
export * from "./pageTerms";
export * from "./pages";
export * from "./routeCdnTags";
export * from "./routes";
export * from "./siteOptions";
export * from "./systemState";
export * from "./templates";
export * from "./terms";
