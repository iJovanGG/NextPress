import type { PageElementConfig, SerializedPageElement } from "NextPress/page-builder/registry/types";
import { iconSvg } from "NextPress/icons/iconValue";

// Plain-data view safe to pass from a Server Component to a client one.
// Components and file paths are dropped -- functions cannot cross the RSC
// boundary, and the client resolves components from its own map by id.
export function serializeElement(id: string, config: PageElementConfig): SerializedPageElement {
  return {
    id,
    ...(config.strategy === "client" ? { src: config.path } : {}),
    label: config.label ?? id,
    ...(config.icon ? { icon: iconSvg(config.icon) } : {}),
    ...(config.category ? { category: config.category } : {}),
    elementType: config.elementType ?? "element",
    hasChildren: config.hasChildren ?? false,
    childrenType: config.childrenType ?? "*",
    childrenExclude: config.childrenExclude,
    initialChild: config.initialChild,
    maxChildren: config.maxChildren,
    childWrapperClasses: config.childWrapperClasses,
    ...(config.agentDescription ? { agentDescription: config.agentDescription } : {}),
    ...(config.agentCreateHint ? { agentCreateHint: config.agentCreateHint } : {}),
    ...(config.loadData || config.loadCoreData ? { hasInitialData: true } : {}),
    settings: config.settings ?? [],
    styleSettings: config.styleSettings ?? [],
    sections: config.sections,
  };
}
