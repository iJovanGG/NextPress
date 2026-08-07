import type { ReactNode } from "react";
import Link from "next/link";

// A cpanel screen: the scroll area, the title row and its actions.
export default function AdminPage({
  back,
  title,
  description,
  actions,
  children,
}: {
  // The parent screen, linked above the title.
  back?: { href: string; label: string };
  title: ReactNode;
  description?: ReactNode;
  // Right of the title, such as an "Add New" link.
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="nextpress-page flex flex-1 flex-col overflow-y-auto p-4 md:p-6">
      <div className="mx-auto w-full max-w-screen-2xl">
        <header className="nextpress-page-header mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {back && (
              <Link
                href={back.href}
                className="mb-2 inline-block text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
              >
                &larr; {back.label}
              </Link>
            )}
            <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">{title}</h1>
            {description && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
