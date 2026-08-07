"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

// Below lg the sidebar is a drawer; from lg up it collapses to icons.
const DESKTOP_QUERY = "(min-width: 1024px)";

interface SidebarState {
  // Desktop only: full width, or icons only.
  expanded: boolean;
  // A collapsed sidebar shows full width while the pointer is over it.
  hovered: boolean;
  mobileOpen: boolean;
  setHovered: (hovered: boolean) => void;
  closeMobile: () => void;
  // Collapses on desktop, opens the drawer below lg.
  toggle: () => void;
}

const SidebarContext = createContext<SidebarState | undefined>(undefined);

export function useSidebar(): SidebarState {
  const state = useContext(SidebarContext);
  if (!state) throw new Error("[nextpress] useSidebar outside SidebarProvider");
  return state;
}

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [expanded, setExpanded] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const [shownPath, setShownPath] = useState(pathname);

  // A link in the drawer navigates; the drawer then has done its job.
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMobileOpen(false);
  }

  const toggle = () => {
    if (window.matchMedia(DESKTOP_QUERY).matches) setExpanded((e) => !e);
    else setMobileOpen((o) => !o);
  };

  return (
    <SidebarContext.Provider
      value={{
        expanded,
        hovered,
        mobileOpen,
        setHovered,
        closeMobile: () => setMobileOpen(false),
        toggle,
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function SidebarBackdrop() {
  const { mobileOpen, closeMobile } = useSidebar();
  if (!mobileOpen) return null;

  return (
    <div
      aria-hidden="true"
      onClick={closeMobile}
      className="fixed inset-0 z-40 bg-gray-900/50 lg:hidden"
    />
  );
}
