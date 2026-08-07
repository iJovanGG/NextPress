import type { ComponentType, ReactNode } from "react";
import type {
  ContentField,
  ElementSettingField,
  SettingSections,
} from "NextPress/page-builder/element-settings/settingsTypes";
import type { LoadDataContext } from "NextPress/page-builder/registry/dataLoader";

// "component" is for core elements the app imports normally (Container, Image):
// no compiled artifact, no path -- the component itself is registered. "client"
// and "server" both load a compiled plugin file from `path`.
export type RenderStrategy = "client" | "server" | "component";

// "element" is wrapped in a BuilderShell that supplies selection/drag chrome.
// "structural" elements (Container) render that chrome themselves via
// useShellBehavior, so no wrapper box sits between them and their parent's
// layout -- a wrapper there would intercept the flex/grid role the element is
// supposed to hold.
export type ElementType = "element" | "structural";

// Where an element renders, passed to it as `documentContext`. An element can
// show an editor hint in the builder and nothing on the live page.
export type DocumentContext = "builder" | "live";

export type PageElementComponent = ComponentType<{
  children?: ReactNode;
  [prop: string]: unknown;
}>;

interface PageElementConfigBase {
  label?: string;
  // An icon value (NextPress/icons/iconValue) for the builder's elements
  // panel. Checked when an addon registers it.
  icon?: string;
  category?: string;
  // Defaults to "element".
  elementType?: ElementType;
  // Used instead of `component` when rendering in builder mode.
  builderModeComponent?: PageElementComponent;
  // Used instead of `path` when rendering a file-backed element in builder mode.
  builderModePath?: string;
  // What the element is for, in the builder assistant's catalog.
  agentDescription?: string;
  // What the assistant must do after it adds the element, sent with the result of the add.
  agentCreateHint?: string;
  // Roles that get the element by default; see AddonPageElement.
  requiredRoles?: string[];
  hasChildren?: boolean;
  // Element id(s) accepted as children. Defaults to "*".
  childrenType?: string | string[];
  // Element id(s) rejected as children, even when childrenType allows them.
  childrenExclude?: string | string[];
  // Child seeded on creation, so a container never arrives empty.
  initialChild?: string;
  // Unlimited when unset.
  maxChildren?: number;
  // Layout classes for the children wrapper. Defaults to "contents".
  childWrapperClasses?: string;
  // The content fields, editable in the builder and passed to the element as a
  // single `settings` prop.
  settings?: ContentField[];
  // The style fields. Each writes CSS variables, which the element does not receive.
  styleSettings?: ElementSettingField[];
  sections?: SettingSections;
  // "file:<absolute path>;function:<export>". Called on the server before the
  // element renders; its result arrives as the element's `initialData` prop.
  loadData?: string;
  // Core elements only: loadData's role, filled by the host instead of a plugin.
  loadCoreData?: CoreDataLoader;
}

export type CoreDataLoader = (context: LoadDataContext) => Promise<unknown>;

export interface FilePageElementConfig extends PageElementConfigBase {
  strategy: "client" | "server";
  path: string;
  exportName: string;
  // URL of the compiled CSS, when the element imports any.
  stylesheet?: string;
  // The URLs of the shared stylesheets the element requires, in load order.
  requiredStylesheets?: string[];
}

export interface ComponentPageElementConfig extends PageElementConfigBase {
  strategy: "component";
  component: PageElementComponent;
}

export type PageElementConfig =
  | FilePageElementConfig
  | ComponentPageElementConfig;

// What a Server Component can hand to a client one: plain data only.
export interface SerializedPageElement {
  id: string;
  // A client element's bundle URL, the key it registers under.
  src?: string;
  label: string;
  // SVG code.
  icon?: string;
  category?: string;
  elementType: ElementType;
  agentDescription?: string;
  agentCreateHint?: string;
  hasChildren: boolean;
  childrenType: string | string[];
  childrenExclude?: string | string[];
  initialChild?: string;
  maxChildren?: number;
  childWrapperClasses?: string;
  // The content fields.
  settings: ContentField[];
  // The style fields, with their flags set.
  styleSettings: ElementSettingField[];
  // The sections of the Content and Style tabs. The Advanced tab has its own host map.
  sections?: SettingSections;
  // Whether the element declares a loadData source, never the source itself:
  // the canvas only needs to know it should ask for initialData, and the path
  // stays server-side.
  hasInitialData?: boolean;
}
