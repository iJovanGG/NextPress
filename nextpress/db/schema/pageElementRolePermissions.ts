import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Per element, the roles whose toggle differs from the element's requiredRoles
// default. A role is in at most one array, and a row with both arrays empty is
// deleted. Rows of inactive roles or elements are kept for a reactivated addon.
export const pageElementRolePermissions = pgTable("page_element_role_permissions", {
  // Not a foreign key: the element registry is the inventory.
  elementId: text("element_id").primaryKey(),
  allowedRoles: text("allowed_roles").array().notNull().default([]),
  blockedRoles: text("blocked_roles").array().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type PageElementRolePermission = typeof pageElementRolePermissions.$inferSelect;
