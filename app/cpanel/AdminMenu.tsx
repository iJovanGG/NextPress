"use client";

import type { ClientMenuItem } from "NextPress/admin-menu/types/adminMenu";
import MenuNav from "./MenuNav";
import { useSidebar } from "./SidebarContext";

export default function AdminMenu({ items = [] }: { items?: ClientMenuItem[] }) {
  const { expanded, hovered, mobileOpen, setHovered } = useSidebar();
  const wide = expanded || hovered || mobileOpen;

  return (
    <aside
      onMouseEnter={() => !expanded && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col border-r border-gray-200 bg-white px-5 text-gray-900 transition-all duration-300 ease-in-out lg:static lg:z-auto lg:translate-x-0 dark:border-gray-800 dark:bg-gray-900 ${
        wide ? "w-72.5" : "w-22.5"
      } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
    >
      <div className={`flex items-center gap-2.5 py-8 ${wide ? "" : "justify-center"}`}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-lg font-bold text-white">
          N
        </span>
        {wide && (
          <span className="text-xl font-semibold text-gray-900 dark:text-white">
            NextPress
          </span>
        )}
      </div>

      <MenuNav items={items} wide={wide} />
    </aside>
  );
}
