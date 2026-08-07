// The admin menu's types: how an addon declares its sidebar entries, the tree
// the server assembles from them, and the narrowed shape that reaches the
// browser. Routing types live in registries/types/adminPages.ts.

// A top-level admin page as an addon declares it in its manifest. Always
// listed: a screen with no menu presence is a subPage without a menuLabel.
export interface AdminMenuPage {
  // URL segments after the plugin name, Next-style: "list", "edit/[id]".
  path: string;
  // Menu identity, and what a subPage's parentKey names. Defaults to the
  // addon's name. Unique across every addon and core item.
  adminMenuKey?: string;
  // Sidebar position on one scale shared with core items and page types.
  // Core is spaced 10 apart; an addon omitting it sorts after core.
  order?: number;
  title?: string;
  // Required here, unlike on a subPage.
  menuLabel: string;
  // An icon value (NextPress/icons/iconValue). Absent or invalid shows a
  // letter badge.
  icon?: string;
  // Checked by the menu projection and again by the route.
  capability?: string;
  clientRenderFile?: string;
  serverRenderFile?: string;
  // The compiled CSS of the page's imports, when it has any.
  stylesheet?: string;
  // Renders in the RSC graph, so it may be async and read the db. It ships no
  // client bundle; client children it names load their own.
  serverOnly?: boolean;
  // Authoring shorthand for subPages carrying this page's key as parentKey.
  // The compiler flattens them out, so a compiled manifest has none.
  subPages?: AdminMenuSubPage[];
}

// A second-level page. Declared inside a page's subPages, or standalone to
// attach to an item another addon or core owns.
export interface AdminMenuSubPage {
  path: string;
  // The adminMenuKey this hangs under. Injected by the compiler for a nested
  // declaration; written by hand for a standalone one. Naming a key that is
  // not registered leaves the page routable but unlisted.
  parentKey?: string;
  // Position among its siblings, on a scale of its own.
  order?: number;
  title?: string;
  // Absent or empty means routable but unlisted -- there is no `hidden` flag.
  menuLabel?: string;
  capability?: string;
  clientRenderFile?: string;
  serverRenderFile?: string;
  stylesheet?: string;
  serverOnly?: boolean;
}

// One node of the sidebar tree the server holds. `owner` is what removal keys
// on: an addon takes its own nodes away wherever they landed, including ones
// it contributed under someone else's parent.
export interface AdminMenuTreeNode {
  key: string;
  owner: string;
  label: string;
  href?: string;
  // The checked icon value, as declared.
  icon?: string;
  capability?: string;
  order: number;
  children: AdminMenuTreeNode[];
}

// What crosses to the client: no capability strings, no keys, no ordering.
// Pruning has already happened, so what is here is what the user may see.
export interface ClientMenuItem {
  label: string;
  href?: string;
  // SVG code.
  icon?: string;
  children: ClientMenuItem[];
}
