import { listElementRoleOverrides } from "NextPress/db/queries/pageElementRolePermissions";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// One query replaces everything the registry holds. Runs at app start, after a
// local save, and when another instance announces a save.
export async function loadElementPermissions(): Promise<void> {
  const overrides = await listElementRoleOverrides();
  nextpressRegistries.roles.setElementPermissions(overrides);
}
