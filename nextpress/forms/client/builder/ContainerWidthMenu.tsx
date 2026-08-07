"use client";

import { useCallback, useRef, useState } from "react";
import { SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { ChevronDownIcon } from "NextPress/cpanel-components/icons";
import { useDismiss } from "NextPress/cpanel-components/useDismiss";
import { CONTAINER_SIZES, containerSizeById, limitLabel } from "../../shared/containerSizes";

// Picks the container size the canvas shows.
export default function ContainerWidthMenu({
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

  const current = containerSizeById(active) ?? CONTAINER_SIZES[0];

  return (
    <div ref={root} className="relative flex">
      <SecondaryAdminButton
        size="sm"
        onClick={() => setOpen((isOpen) => !isOpen)}
        aria-label={`Container width: ${current.name}`}
        title={`Container width: ${current.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="text-theme-xs">{limitLabel(current)}</span>
        <ChevronDownIcon className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </SecondaryAdminButton>

      {open && (
        <ul
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 flex w-60 flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
        >
          {CONTAINER_SIZES.map((size) => (
            <li key={size.id}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={size.id === current.id}
                onClick={() => {
                  onChoose(size.id);
                  close();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-theme-sm font-medium hover:bg-gray-100 dark:hover:bg-white/5 ${
                  size.id === current.id
                    ? "bg-gray-100 text-gray-900 dark:bg-white/5 dark:text-white"
                    : "text-gray-700 dark:text-gray-300"
                }`}
              >
                <span className="flex-1">{size.name}</span>
                <span className="text-theme-xs text-gray-500 dark:text-gray-400">{limitLabel(size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
