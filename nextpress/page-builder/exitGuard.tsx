"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog, { type ConfirmOptions } from "NextPress/cpanel-components/ConfirmDialog";

interface ExitGuard {
  dirty: boolean;
  setDirty: (dirty: boolean) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ExitGuardContext = createContext<ExitGuard | undefined>(undefined);

export function useBuilderExitGuard(): ExitGuard {
  const guard = useContext(ExitGuardContext);
  if (!guard) throw new Error("[nextpress] useBuilderExitGuard outside BuilderExitGuard");
  return guard;
}

const LEAVE: ConfirmOptions = {
  title: "Leave without saving?",
  message: "This page has changes that are not saved. If you leave, they are lost.",
  confirmLabel: "Leave",
};

// Shared by the builder's frame and its page, so the menu knows when the page
// has unsaved changes. Holds the one confirmation dialog both of them use.
export function BuilderExitGuard({ children }: { children: ReactNode }) {
  const [dirty, setDirty] = useState(false);
  const [request, setRequest] = useState<{
    options: ConfirmOptions;
    resolve: (answer: boolean) => void;
  }>();

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setRequest({ options, resolve })),
    []
  );

  const settle = (answer: boolean) => {
    request?.resolve(answer);
    setRequest(undefined);
  };

  // Reload, tab close and a typed URL. Browsers allow only their own dialog.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const value = useMemo(() => ({ dirty, setDirty, confirm }), [dirty, confirm]);

  return (
    <ExitGuardContext.Provider value={value}>
      {children}
      {request && (
        <ConfirmDialog
          {...request.options}
          onConfirm={() => settle(true)}
          onCancel={() => settle(false)}
        />
      )}
    </ExitGuardContext.Provider>
  );
}

// A click-capture handler for builder chrome: while the page has unsaved
// changes, a plain click on a link asks before it navigates. Ctrl, Shift,
// middle clicks and new-tab links leave the page open, so they pass.
export function useExitLinkGuard() {
  const { dirty, confirm } = useBuilderExitGuard();
  const router = useRouter();

  return (event: MouseEvent<HTMLElement>) => {
    if (!dirty) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    const link = (event.target as HTMLElement).closest("a[href]");
    if (!link || link.getAttribute("target") === "_blank") return;

    event.preventDefault();
    event.stopPropagation();
    const href = link.getAttribute("href")!;
    void confirm(LEAVE).then((leave) => {
      if (leave) router.push(href);
    });
  };
}
