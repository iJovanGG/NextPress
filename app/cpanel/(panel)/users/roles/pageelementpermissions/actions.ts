"use server";

import { revalidatePath } from "next/cache";
import { ADMIN_ROLE } from "NextPress/authorization/capabilityKeys";
import { loadElementPermissions } from "NextPress/authorization/elementPermissions";
import { recordElementPermissionsInvalidation } from "NextPress/authorization/elementPermissionsNotify";
import { getCurrentUserRole } from "NextPress/authorization/roles";
import { defaultAllowsElement } from "NextPress/authorization/roleRegistry";
import { saveRoleElementPermissions } from "NextPress/db/queries/pageElementRolePermissions";
import { canCurrentUserManageRolePageElementPermissions } from "NextPress/guards/sectionGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export type SaveElementPermissionsResult = { ok: true } | { error: string };

// The role and the allowed ids come from the client; the elements, their
// defaults and the active roles are read here, so a stale page cannot invent
// either.
export async function savePageElementPermissions(
  role: string,
  allowedElementIds: string[]
): Promise<SaveElementPermissionsResult> {
  // The page's guard does not cover a direct POST.
  if (!(await canCurrentUserManageRolePageElementPermissions())) return { error: "Not allowed." };

  if (role === ADMIN_ROLE) return { error: "The admin role can place every element." };
  if (role === (await getCurrentUserRole())) return { error: "You cannot change your own role." };
  if (!nextpressRegistries.roles.isActive(role)) return { error: "This role is not active." };

  const allowedSet = new Set(allowedElementIds);
  const changes = { allowed: [] as string[], blocked: [] as string[], cleared: [] as string[] };

  for (const element of nextpressRegistries.elements.values()) {
    const wanted = allowedSet.has(element.id);
    const byDefault = defaultAllowsElement(role, element.requiredRoles);

    if (wanted === byDefault) changes.cleared.push(element.id);
    else if (wanted) changes.allowed.push(element.id);
    else changes.blocked.push(element.id);
  }

  try {
    await saveRoleElementPermissions(role, changes, recordElementPermissionsInvalidation);
  } catch (error) {
    console.error("[nextpress] savePageElementPermissions failed", error);
    return { error: "Could not save." };
  }

  await loadElementPermissions();
  revalidatePath("/cpanel/users/roles/pageelementpermissions");
  return { ok: true };
}
