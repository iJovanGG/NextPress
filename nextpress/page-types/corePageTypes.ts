import { DEFAULT_CAPABILITY_TYPE } from "NextPress/authorization/capabilityNames.mjs";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";

// Relative to the nextpress folder, core's addon folder.
export const CORE_LAYOUT_DEFAULT = "templates/defaults/page-layout.json";

export const CORE_ARCHIVE_LAYOUT_DEFAULT = "templates/defaults/archive-layout.json";
export const CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT = "templates/defaults/archive-layout.styles.json";

// The host's own type, registered like an addon's under the reserved owner so
// every consumer reads one list.
export const CORE_PAGE_TYPES = [
  {
    name: CORE_PAGE_TYPE,
    label: "Page",
    pluralLabel: "Pages",
    adminMenuIcon: "page",
    layout: { content: CORE_LAYOUT_DEFAULT },
    // The set every type inherits by declaring none, which is why an
    // addon may not claim this value for itself.
    capabilityType: DEFAULT_CAPABILITY_TYPE,
  },
];
