import { inArray } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import type { ElementRoleOverride } from "NextPress/authorization/roleRegistry";
import {
  pageElementRolePermissions,
  type PageElementRolePermission,
} from "../schema/pageElementRolePermissions";

function toElementRoleOverride(row: PageElementRolePermission): ElementRoleOverride {
  return { elementId: row.elementId, allowedRoles: row.allowedRoles, blockedRoles: row.blockedRoles };
}

export async function listElementRoleOverrides(): Promise<ElementRoleOverride[]> {
  const rows = await db.select().from(pageElementRolePermissions);
  return rows.map(toElementRoleOverride);
}

export interface RoleElementChanges {
  allowed: string[];
  blocked: string[];
  // Elements whose toggle equals the default: the role leaves both arrays.
  cleared: string[];
}

function without(roles: string[], role: string): string[] {
  return roles.filter((name) => name !== role);
}

// One transaction, so a role is never half-saved; a row left with both arrays
// empty is deleted. `recordEvent` runs last, so its failure rolls the save back.
export async function saveRoleElementPermissions(
  role: string,
  changes: RoleElementChanges,
  recordEvent: (tx: DbExecutor) => Promise<void>
): Promise<void> {
  const touched = [...changes.allowed, ...changes.blocked, ...changes.cleared];
  if (touched.length === 0) return;

  await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(pageElementRolePermissions)
      .where(inArray(pageElementRolePermissions.elementId, touched));
    const byElement = new Map(existing.map((row) => [row.elementId, row]));

    const next = touched.map((elementId) => {
      const row = byElement.get(elementId);
      const allowedRoles = without(row?.allowedRoles ?? [], role);
      const blockedRoles = without(row?.blockedRoles ?? [], role);

      if (changes.allowed.includes(elementId)) allowedRoles.push(role);
      if (changes.blocked.includes(elementId)) blockedRoles.push(role);

      return { elementId, allowedRoles, blockedRoles };
    });

    const empty = next.filter((row) => row.allowedRoles.length + row.blockedRoles.length === 0);
    const kept = next.filter((row) => row.allowedRoles.length + row.blockedRoles.length > 0);

    if (empty.length > 0) {
      await tx.delete(pageElementRolePermissions).where(
        inArray(pageElementRolePermissions.elementId, empty.map((row) => row.elementId))
      );
    }

    for (const row of kept) {
      await tx
        .insert(pageElementRolePermissions)
        .values(row)
        .onConflictDoUpdate({
          target: pageElementRolePermissions.elementId,
          set: {
            allowedRoles: row.allowedRoles,
            blockedRoles: row.blockedRoles,
            updatedAt: new Date(),
          },
        });
    }

    await recordEvent(tx);
  });
}
