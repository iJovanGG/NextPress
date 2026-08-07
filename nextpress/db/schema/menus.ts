import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { routes } from "./routes";

export const menuItemTypes = ["customUrl", "route", "functional"] as const;
export type MenuItemType = (typeof menuItemTypes)[number];

export const menuItemTypeEnum = pgEnum("menu_item_type", menuItemTypes);

// One row per item of a named menu. A save replaces every row of its menu, so
// ids are not stable across saves.
export const menuItems = pgTable(
  "menu_items",
  {
    id: serial("id").primaryKey(),

    menuName: text("menu_name").notNull(),

    parentId: integer("parent_id").references((): AnyPgColumn => menuItems.id, {
      onDelete: "cascade",
    }),

    // Order among the items that share a parent.
    position: integer("position").notNull(),

    label: text("label").notNull(),

    menuItemType: menuItemTypeEnum("menu_item_type").notNull(),

    // deleteRoute deletes the item first; set null only covers a delete outside it.
    routeId: integer("route_id").references(() => routes.id, {
      onDelete: "set null",
    }),

    customUrl: text("custom_url"),

    functionalMenuItemName: text("functional_menu_item_name"),

    // Set on customUrl items only.
    openInNewTab: boolean("open_in_new_tab").notNull().default(false),
  },
  (table) => [
    index("menu_items_menu_name_idx").on(table.menuName),
    index("menu_items_parent_id_idx").on(table.parentId),
  ]
);

export type MenuItemRow = typeof menuItems.$inferSelect;
export type NewMenuItemRow = typeof menuItems.$inferInsert;
