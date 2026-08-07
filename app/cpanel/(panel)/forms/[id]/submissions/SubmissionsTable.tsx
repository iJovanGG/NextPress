"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "NextPress/cpanel-components/ConfirmDialog";
import AdminTable from "NextPress/cpanel-components/table/AdminTable";
import type { AdminTableConfig, TableResult } from "NextPress/cpanel-components/table/types";
import type { FormSubmission } from "NextPress/db/queries/formSubmissions";
import { formatDateTime } from "NextPress/helpers/format";
import {
  acknowledgeFormSubmissionAction,
  acknowledgeFormSubmissionsAction,
  deleteFormSubmissionAction,
  deleteFormSubmissionsAction,
  fetchFormSubmissions,
} from "../../actions";
import { LocalDateTime } from "NextPress/components/DateTimeElements";
import SubmissionModal from "./SubmissionModal";

export const SUBMISSIONS_PER_PAGE = 20;

function bulkDeleteMessage(count: number): string {
  const submissions = count === 1 ? "1 submission" : `${count} submissions`;
  return `Delete ${submissions}? This cannot be undone.`;
}

export default function SubmissionsTable({
  formId,
  formName,
  initialData,
}: {
  formId: number;
  formName: string;
  initialData: TableResult<FormSubmission>;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [viewing, setViewing] = useState<FormSubmission>();
  const [deleting, setDeleting] = useState<FormSubmission>();
  const [bulkDeleting, setBulkDeleting] = useState<{ count: number; resolve: (yes: boolean) => void }>();
  const [error, setError] = useState<string>();
  // A new version remounts the table, so it loads its page again after a delete or an acknowledge.
  const [version, setVersion] = useState(0);

  const reloadTable = useCallback(() => {
    setError(undefined);
    setVersion((current) => current + 1);
    router.refresh();
  }, [router]);

  const acknowledge = useCallback(
    (submission: FormSubmission) => {
      startTransition(async () => {
        const acknowledged = await acknowledgeFormSubmissionAction(submission.id);
        if (!acknowledged.ok) {
          setError(acknowledged.error);
          return;
        }
        const { readByDate, readByName } = acknowledged;
        setViewing((open) => (open?.id === submission.id ? { ...open, readByDate, readByName } : open));
        reloadTable();
      });
    },
    [reloadTable]
  );

  const acknowledgeAll = useCallback(
    async (submissions: FormSubmission[]): Promise<boolean> => {
      const acknowledged = await acknowledgeFormSubmissionsAction(submissions.map((submission) => submission.id));
      if (!acknowledged.ok) {
        setError(acknowledged.error);
        return false;
      }
      reloadTable();
      return true;
    },
    [reloadTable]
  );

  // False when the user cancels, so the table keeps the selection.
  const deleteAll = useCallback(
    async (submissions: FormSubmission[]): Promise<boolean> => {
      const confirmed = await new Promise<boolean>((resolve) => setBulkDeleting({ count: submissions.length, resolve }));
      if (!confirmed) return false;

      const ids = submissions.map((submission) => submission.id);
      const deleted = await deleteFormSubmissionsAction(ids);
      if (!deleted.ok) {
        setError(deleted.error);
        return false;
      }
      reloadTable();
      return true;
    },
    [reloadTable]
  );

  function answerBulkDelete(confirmed: boolean) {
    bulkDeleting?.resolve(confirmed);
    setBulkDeleting(undefined);
  }

  const config = useMemo<AdminTableConfig<FormSubmission>>(
    () => ({
      getData: async (query) => {
        const listed = await fetchFormSubmissions(formId, query.page, query.perPage);
        if (!listed.ok) throw new Error(listed.error);
        return { rows: listed.submissions, total: listed.total };
      },
      rowKey: (submission) => submission.id,
      perPage: SUBMISSIONS_PER_PAGE,
      emptyMessage: "No submissions yet.",
      rowClassName: (submission) => (submission.readByDate ? undefined : "font-semibold"),
      // The acknowledge skips the read rows in the selection, so they keep their first reader.
      bulkMethods: () => [
        { label: "Acknowledge", method: acknowledgeAll },
        { label: "Delete", method: deleteAll },
      ],
      columns: () => [
        {
          key: "createdAt",
          label: "Date",
          render: (submission) => (
            <span className="whitespace-nowrap">
              <LocalDateTime value={submission.createdAt} />
            </span>
          ),
        },
        {
          key: "form",
          label: "Form",
          render: () => formName,
        },
        {
          key: "submittedBy",
          label: "Submitted by",
          render: (submission) => submission.submittedBy ?? "—",
        },
        {
          key: "acknowledged",
          label: "Acknowledged",
          render: (submission) =>
            submission.readByDate ? (
              "Yes"
            ) : (
              <button type="button" onClick={() => acknowledge(submission)} className="cursor-pointer font-normal text-brand-500 hover:underline">
                Acknowledge
              </button>
            ),
        },
        {
          key: "actions",
          label: "",
          render: (submission) => (
            <div className="flex gap-3 whitespace-nowrap">
              <button type="button" onClick={() => setViewing(submission)} className="cursor-pointer font-normal text-brand-500 hover:underline">
                View
              </button>
              <button
                type="button"
                onClick={() => setDeleting(submission)}
                className="cursor-pointer font-normal text-error-500 hover:underline dark:text-error-400"
              >
                Delete
              </button>
            </div>
          ),
        },
      ],
    }),
    [formId, formName, acknowledge, acknowledgeAll, deleteAll]
  );

  function confirmDelete(submission: FormSubmission) {
    setDeleting(undefined);
    startTransition(async () => {
      const deleted = await deleteFormSubmissionAction(submission.id);
      if (!deleted.ok) {
        setError(deleted.error);
        return;
      }
      reloadTable();
    });
  }

  return (
    <>
      {error && <p className="mb-3 text-sm text-error-600 dark:text-error-400">{error}</p>}
      <AdminTable key={version} config={config} initialData={initialData} />
      {viewing && (
        <SubmissionModal
          submission={viewing}
          formName={formName}
          error={error}
          onAcknowledge={() => acknowledge(viewing)}
          onClose={() => setViewing(undefined)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete submission"
          message={`Delete the submission from ${formatDateTime(deleting.createdAt)}? This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => confirmDelete(deleting)}
        />
      )}
      {bulkDeleting && (
        <ConfirmDialog
          title="Delete submissions"
          message={bulkDeleteMessage(bulkDeleting.count)}
          confirmLabel="Delete"
          onCancel={() => answerBulkDelete(false)}
          onConfirm={() => answerBulkDelete(true)}
        />
      )}
    </>
  );
}
