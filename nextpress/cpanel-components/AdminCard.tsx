import type { ReactNode } from "react";

// A bordered panel for a form or a group of settings. The title row is
// optional; without it the body starts at the top.
export default function AdminCard({
  title,
  description,
  className = "",
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section
      className={`nextpress-card rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3 ${className}`.trim()}
    >
      {title && (
        <div className="border-b border-gray-100 px-6 py-5 dark:border-gray-800">
          <h2 className="text-base font-medium text-gray-800 dark:text-white/90">{title}</h2>
          {description && (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>
          )}
        </div>
      )}
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  );
}
