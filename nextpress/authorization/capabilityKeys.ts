// The capabilities core ships: one per cpanel section, plus the granular user
// capabilities WordPress splits the Users screen into. An addon may declare any
// name it likes. Pages are absent: a page type's permissions come from its
// capabilityType, core's included -- see capabilityNames.mjs.
export const CoreCapabilities = {
  // The cpanel and the bar on live pages. Camel case on purpose.
  CpanelAccess: "cpanelAccess",
  MediaUpload: "media_upload",
  ManageMedia: "manage_media",
  ManageTemplates: "manage_templates",
  ManagePlugins: "manage_plugins",
  ManageOptions: "manage_options",
  ManageMenus: "manage_menus",
  ManageMailTemplates: "manage_mail_templates",
  ManageForms: "manage_forms",
  // The default for each capability key a taxonomy leaves out.
  ManageTerms: "manage_terms",
  ListUsers: "list_users",
  CreateUsers: "create_users",
  EditUsers: "edit_users",
  PromoteUsers: "promote_users",
  DeleteUsers: "delete_users",
  ManageRolePageElementPermissions: "manage_role_page_element_permissions",
  // The chat of the page builder, which runs on the site's AI keys.
  UseBuilderAssistant: "use_builder_assistant",
} as const;

export type CoreCapability =
  (typeof CoreCapabilities)[keyof typeof CoreCapabilities];

// Core names autocomplete, an addon's arbitrary string still type-checks. The
// `& {}` is what stops TypeScript collapsing the union into plain string.
export type CapabilityInput = CoreCapability | (string & {});

export const ADMIN_ROLE = "admin";
