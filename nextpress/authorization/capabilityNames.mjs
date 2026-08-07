
export const DEFAULT_CAPABILITY_TYPE = "pages";


export const CORE_CAPABILITY_NAMES = [
  "cpanelAccess",
  "media_upload",
  "manage_media",
  "manage_templates",
  "manage_plugins",
  "manage_options",
  "manage_menus",
  "manage_mail_templates",
  "manage_forms",
  "manage_terms",
  "list_users",
  "create_users",
  "edit_users",
  "promote_users",
  "delete_users",
  "manage_role_page_element_permissions",
  "use_builder_assistant",
];


// What a taxonomy's `capabilities` object may name, one capability each. A
// key left out falls back to manage_terms.
export const TAXONOMY_CAPABILITY_KEYS = ["manage", "edit", "delete", "assign"];
export const DEFAULT_TAXONOMY_CAPABILITY = "manage_terms";

export const CAPABILITY_STEMS = [
  "edit",
  "edit_others",
  "edit_published",
  "publish",
  "delete",
  "delete_others",
  "delete_published",
];

// The label each stem takes, with the page type's plural label substituted.
const STEM_LABELS = {
  edit: (label) => `Edit ${label}`,
  edit_others: (label) => `Edit others' ${label}`,
  edit_published: (label) => `Edit published ${label}`,
  publish: (label) => `Publish ${label}`,
  delete: (label) => `Delete ${label}`,
  delete_others: (label) => `Delete others' ${label}`,
  delete_published: (label) => `Delete published ${label}`,
};


export function capabilityName(stem, capabilityType) {
  return `${stem}_${capabilityType}`;
}

export function capabilityNames(capabilityType) {
  return CAPABILITY_STEMS.map((stem) => capabilityName(stem, capabilityType));
}

export function capabilityDeclarations(capabilityType, pluralLabel) {
  return CAPABILITY_STEMS.map((stem) => ({
    name: capabilityName(stem, capabilityType),
    label: STEM_LABELS[stem](pluralLabel),
  }));
}
