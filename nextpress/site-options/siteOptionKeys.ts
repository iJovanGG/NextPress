// The standard options core ships. A plugin may store any key it likes; these
// exist so the common ones autocomplete and a rename is a single edit.
export const SiteOptionKeys = {
  SiteName: "site.name",
  SiteSlogan: "site.slogan",
  SiteLogo: "site.logo",
  SiteLogoDark: "site.logoDark",
  MenuNames: "menus.names",
  MailFrom: "mail.from",
  DateFormat: "site.dateFormat",
  TimeFormat: "site.timeFormat",
  TimeZone: "site.timeZone",
  SiteDescription: "seo.description",
  DefaultShareImage: "seo.shareImage",
  SiteLocale: "seo.locale",
  TwitterHandle: "seo.twitterHandle",
  ThemeVariables: "theme.variables",
  ThemeVariablesCss: "theme.variablesCss",
} as const;

export type SiteOptionKey =
  (typeof SiteOptionKeys)[keyof typeof SiteOptionKeys];

// Predefined keys autocomplete, arbitrary strings still type-check. The `& {}`
// is what stops TypeScript collapsing the union into plain string.
export type SiteOptionKeyInput = SiteOptionKey | (string & {});
