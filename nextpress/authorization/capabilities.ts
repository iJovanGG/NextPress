import { currentUser } from "NextPress/authentication/currentUser";
import type { CapabilityCheck } from "./capabilityTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";


export async function currentCapabilities(): Promise<Set<string>> {
  const user = await currentUser();
  return (user && nextpressRegistries.roles.capsFor(user.userRole)) ?? new Set();
}

// Every one of them must be held. An empty capability param permits: a route that
// declares none is unrestricted, unlike WordPress's current_user_can, which
// denies one.
export async function currentUserCan(
  ...capabilities: (string | undefined)[]
): Promise<boolean> {
  const user = await currentUser();
  return nextpressRegistries.roles.hasCaps(user?.userRole ?? "", ...capabilities);
}

// Omitting the checker permits everything, where an empty set would deny.
export function capabilityCheck(caps: Set<string>): CapabilityCheck {
  return (capability) => !capability || caps.has(capability);
}
