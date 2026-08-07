import type { PageStatus } from "NextPress/db/schema/pages";

// One tone per status, so a new status is a missing key here rather than a
// silent fall into the draft styling.
const STATUS_TONES: Record<PageStatus, string> = {
  draft: "bg-gray-100 text-gray-700 dark:bg-white/5 dark:text-white/80",
  published: "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500",
  trash: "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500",
};

export default function PageStatusBadge({ status }: { status: PageStatus }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-theme-xs font-medium ${STATUS_TONES[status]}`}
    >
      {status}
    </span>
  );
}
