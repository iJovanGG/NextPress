"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import { ErrorAlert } from "NextPress/cpanel-components/AdminAlert";
import { formatDateTime } from "NextPress/helpers/format";
import { describeUserAgent } from "NextPress/helpers/userAgent";
import type { UserSession } from "NextPress/db/queries/sessions";
import { endUserSession } from "../actions";

const HEAD =
  "whitespace-nowrap px-5 py-3 text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400";
const CELL = "whitespace-nowrap px-5 py-3.5 align-middle";

export default function UserSessions({
  userId,
  sessions,
  currentSessionId,
}: {
  userId: string;
  sessions: UserSession[];
  // Absent when viewing someone else: none of their sessions is this device.
  currentSessionId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [endingId, setEndingId] = useState<string>();
  const [error, setError] = useState<string>();

  const end = (sessionId: string) => {
    setEndingId(sessionId);
    setError(undefined);

    startTransition(async () => {
      const result = await endUserSession(userId, sessionId);
      setEndingId(undefined);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      // replace(), outside the router: the action revalidated this route, and a
      // push would queue behind that re-render before leaving.
      if (sessionId === currentSessionId) {
        window.location.replace("/login");
        return;
      }

      router.refresh();
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-medium text-gray-800 dark:text-white/90">Active sessions</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Last active is refreshed about once a day, not on every request.
        </p>
      </div>

      {sessions.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white px-5 py-8 text-center text-sm text-gray-500 dark:border-white/5 dark:bg-white/3 dark:text-gray-400">
          No active sessions.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/5 dark:bg-white/3">
          <table className="w-full text-theme-sm text-gray-700 dark:text-gray-300">
            <thead className="border-b border-gray-100 dark:border-white/5">
              <tr>
                <th className={HEAD}>Device</th>
                <th className={HEAD}>IP</th>
                <th className={HEAD}>Signed in</th>
                <th className={HEAD}>Last active</th>
                <th className={HEAD}>Expires</th>
                <th className={HEAD}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>

            <tbody>
              {sessions.map((entry) => {
                const isCurrent = entry.id === currentSessionId;

                return (
                  <tr
                    key={entry.id}
                    className="border-b border-gray-100 last:border-0 dark:border-white/5"
                  >
                    <td className={CELL}>
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-gray-800 dark:text-white/90">
                          {describeUserAgent(entry.userAgent)}
                        </span>
                        {isCurrent && (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-theme-xs font-medium text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
                            This device
                          </span>
                        )}
                      </span>
                    </td>
                    {/* Empty string, not null, is what better-auth writes when
                        it has no header to read. */}
                    <td
                      className={`${CELL} max-w-56 truncate font-mono text-theme-xs text-gray-500 dark:text-gray-400`}
                      title={entry.ipAddress || undefined}
                    >
                      {entry.ipAddress || "\u2014"}
                    </td>
                    <td className={CELL}>{formatDateTime(entry.createdAt)}</td>
                    <td className={CELL}>{formatDateTime(entry.updatedAt)}</td>
                    <td className={CELL}>{formatDateTime(entry.expiresAt)}</td>
                    <td className={`${CELL} text-right`}>
                      <DangerAdminButton
                        type="button"
                        size="sm"
                        onClick={() => end(entry.id)}
                        disabled={pending}
                      >
                        {endingId === entry.id ? "Ending..." : "End session"}
                      </DangerAdminButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {error && <ErrorAlert>{error}</ErrorAlert>}
    </section>
  );
}
