import { ADMIN_ROLE, CoreCapabilities } from "./capabilityKeys";
import {
  DEFAULT_CAPABILITY_TYPE,
  capabilityNames,
} from "./capabilityNames.mjs";

// Registered under the reserved owner "core", which never unregisters. Admin
// holds every core capability because it is what a bare install signs in as.
export const CORE_ROLES = [
  {
    name: ADMIN_ROLE,
    label: "Administrator",
    capabilities: [
      ...Object.values(CoreCapabilities),
      ...capabilityNames(DEFAULT_CAPABILITY_TYPE),
    ],
  },
];
