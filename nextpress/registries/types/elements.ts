import type {
  ContentField,
  SettingSections,
  StyleField,
} from "NextPress/page-builder/element-settings/settingsTypes";

// The compiled form of a required stylesheet; an outside URL has only `url`.
// `files` comes from the compile, and activation replaces it with `hash`, the v query of `url`.
export interface RequiredStylesheet {
  url: string;
  files?: string[];
  hash?: string;
}

// One page element as an addon declares it in its manifest.
export interface AddonPageElement {
  name: string;
  label?: string;
  // An icon value (NextPress/icons/iconValue) for the builder's elements
  // panel. Invalid is reported and dropped at registration.
  icon?: string;
  // The group of the element in the builder's elements panel. No category
  // puts the element in "Uncategorized".
  category?: string;
  clientRenderFile?: string;
  serverRenderFile?: string;
  // The compiled CSS of the element's imports, when it has any.
  stylesheet?: string;
  // Written by activation: the v query of `stylesheet`.
  stylesheetHash?: string;
  // Shared stylesheets that load once per page, before the element stylesheets.
  // The author writes paths or outside URLs; the compile makes each one an object.
  requiredStylesheets?: RequiredStylesheet[];
  // "file:<path>;function:<export>" -- server-side data fetched before the
  // element renders and passed to it as `initialData`. Whatever it returns is
  // serialised into the page, so the query must not select more than the
  // element displays.
  loadData?: string;
  // The content fields, on the Content tab.
  settings?: ContentField[];
  // The style fields, on the Style tab. Each one writes a CSS variable.
  styleSettings?: StyleField[];
  // Serves the Content and Style tabs. Compile removes the sections that no
  // field uses.
  sections?: SettingSections;
  // What the element is for, in the builder assistant's catalog.
  agentDescription?: string;
  // What the assistant must do after it adds the element, sent with the result of the add.
  agentCreateHint?: string;
  // Roles that get the element by default. No list means every role; an empty
  // list means the admin only. Unknown role names are kept.
  requiredRoles?: string[];
  hasChildren?: boolean;
  childrenType?: string | string[];
  childrenExclude?: string | string[];
  initialChild?: string;
  maxChildren?: number;
  childWrapperClasses?: string;
}
