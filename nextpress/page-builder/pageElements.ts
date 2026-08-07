import {
  coreElementComponents,
  type CoreElementComponents,
} from "NextPress/page-builder/coreElementComponents";
import type {
  ComponentPageElementConfig,
  FilePageElementConfig,
  PageElementConfig,
} from "NextPress/page-builder/registry/types";
import type { RegisteredElement } from "NextPress/registries/elementRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

function sharedConfig(element: RegisteredElement) {
  return {
    label: element.label ?? element.name,
    icon: element.icon,
    category: element.category,
    agentDescription: element.agentDescription,
    agentCreateHint: element.agentCreateHint,
    requiredRoles: element.requiredRoles,
    hasChildren: element.hasChildren,
    childrenType: element.childrenType,
    childrenExclude: element.childrenExclude,
    initialChild: element.initialChild,
    maxChildren: element.maxChildren,
    childWrapperClasses: element.childWrapperClasses,
    settings: element.settings,
    styleSettings: element.styleSettings,
    sections: element.sections,
  };
}

function coreConfig(
  element: RegisteredElement,
  components: CoreElementComponents
): ComponentPageElementConfig {
  return { ...sharedConfig(element), strategy: "component", ...components };
}

function addonConfig(element: RegisteredElement): FilePageElementConfig {
  return {
    ...sharedConfig(element),
    strategy: "client",
    path: element.clientRenderFile ?? "",
    stylesheet: element.stylesheet,
    requiredStylesheets: element.requiredStylesheets?.map((required) => required.url),
    exportName: "default",
    loadData: element.loadData,
  };
}

// Keyed by the registry entry: an activation registers a new entry object, so
// a stale config is never found. Here, not on the entry, since the components
// must come from the RSC graph.
const configs = new WeakMap<RegisteredElement, PageElementConfig>();

function toConfig(element: RegisteredElement): PageElementConfig {
  let config = configs.get(element);
  if (!config) {
    const components = coreElementComponents[element.id];
    config = components ? coreConfig(element, components) : addonConfig(element);
    configs.set(element, config);
  }
  return config;
}

export function pageElement(id: string): PageElementConfig | undefined {
  const element = nextpressRegistries.elements.get(id);
  return element && toConfig(element);
}

// Core first: registerCore runs before any addon.
export function pageElements(): [string, PageElementConfig][] {
  return nextpressRegistries.elements
    .values()
    .map((element): [string, PageElementConfig] => [element.id, toConfig(element)]);
}
