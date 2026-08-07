import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface UserContext {
  userId: string;
  role: string;
  caps: Set<string>;
}

// Synchronous and database-free, so the request store and the page builder can
// import it without reaching the db client: the registry is built at boot from
// manifests, making this a map lookup. An unknown role holds nothing rather
// than throwing -- roles.isActive is what refuses it.
export function generateUserContext(userId: string, role: string): UserContext {
  return { userId, role, caps: nextpressRegistries.roles.capsFor(role) ?? new Set() };
}
