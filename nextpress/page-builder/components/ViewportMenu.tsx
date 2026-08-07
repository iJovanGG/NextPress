"use client";

import { useCallback, useRef, useState, type ComponentType } from "react";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import {
  ChevronDownIcon,
  LaptopIcon,
  MonitorIcon,
  PhoneIcon,
  TabletIcon,
  type IconProps,
} from "NextPress/cpanel-components/icons";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { VIEWPORTS, viewportById, type Viewport, type ViewportIcon } from "../viewports";

const ICONS: Record<ViewportIcon, ComponentType<IconProps>> = {
  monitor: MonitorIcon,
  laptop: LaptopIcon,
  tablet: TabletIcon,
  phone: PhoneIcon,
};

export function ViewportIconFor({ viewport, className }: { viewport: Viewport; className?: string }) {
  const Icon = ICONS[viewport.icon];
  return <Icon className={className} />;
}

// "≤ 1024px", or "Any width" for Desktop.
export function widthLabel(viewport: Viewport): string {
  return viewport.maxWidth === undefined ? "Any width" : `≤ ${viewport.maxWidth}px`;
}

export default function ViewportMenu({
  active,
  onChoose,
}: {
  active: string;
  onChoose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, close);

  const current = viewportById(active) ?? VIEWPORTS[0];

  return (
    <div ref={root} className="relative flex">
      <SecondaryAdminButton
        size="sm"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Viewport: ${current.label}`}
        title={`Viewport: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <ViewportIconFor viewport={current} className="size-4" />
        <ChevronDownIcon
          className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </SecondaryAdminButton>

      {open && (
        <ul
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 flex w-60 flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
        >
          {VIEWPORTS.map((viewport) => (
            <li key={viewport.id}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={viewport.id === current.id}
                onClick={() => {
                  onChoose(viewport.id);
                  close();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-theme-sm font-medium hover:bg-gray-100 dark:hover:bg-white/5 ${
                  viewport.id === current.id
                    ? "bg-gray-100 text-gray-900 dark:bg-white/5 dark:text-white"
                    : "text-gray-700 dark:text-gray-300"
                }`}
              >
                <ViewportIconFor viewport={viewport} className="size-5 shrink-0" />
                <span className="flex-1">{viewport.label}</span>
                <span className="text-theme-xs text-gray-500 dark:text-gray-400">{widthLabel(viewport)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
