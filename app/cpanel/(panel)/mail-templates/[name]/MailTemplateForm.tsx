"use client";

import { useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import AdminButton, {
  PrimaryAdminButton,
} from "NextPress/cpanel-components/AdminButton";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import { mailFieldHighlights } from "NextPress/mail/mailHighlights";
import type { MailTemplateEdit } from "NextPress/mail/mailTemplateEdits";
import type { ResolvedMailTemplate } from "NextPress/mail/types";
import { resetMailTemplate, saveMailTemplate } from "./actions";
import AdminCard from "NextPress/cpanel-components/AdminCard";

function toEdit(template: ResolvedMailTemplate): MailTemplateEdit {
  return {
    label: template.label,
    description: template.description,
    subject: template.subject,
    html: template.content.html,
    text: template.content.text,
  };
}

export default function MailTemplateForm({
  initial,
}: {
  initial: ResolvedMailTemplate;
}) {
  const [values, setValues] = useState<MailTemplateEdit>(() => toEdit(initial));
  const [edited, setEdited] = useState(initial.edited);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ message?: string; error?: string }>({});
  const highlights = useMemo(() => mailFieldHighlights(initial.mailFields), [initial.mailFields]);
  const [pending, startTransition] = useTransition();

  function change(field: keyof MailTemplateEdit) {
    return (next: string | undefined) => {
      setValues((current) => ({ ...current, [field]: next ?? "" }));
      setDirty(true);
    };
  }

  function apply(result: Awaited<ReturnType<typeof saveMailTemplate>>, message: string) {
    if (!result.ok) {
      setStatus({ error: result.error });
      return;
    }
    setValues(toEdit(result.template));
    setEdited(result.template.edited);
    setDirty(false);
    setStatus({ message });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      apply(await saveMailTemplate(initial.name, values), "Saved.");
    });
  }

  function onReset() {
    if (!window.confirm("Discard your edits and go back to the default content?")) return;
    startTransition(async () => {
      apply(await resetMailTemplate(initial.name), "Reset to default.");
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid grid-cols-1 items-start gap-8 xl:grid-cols-2"
    >
      <AdminCard className="min-w-0">
        <div className="flex flex-col gap-6">
          <Field label="Label" htmlFor="mail-label">
            <ControlInput
              type="text"
              id="mail-label"
              name="label"
              value={values.label}
              onChange={change("label")}
            />
          </Field>

          <Field label="Description" htmlFor="mail-description">
            <ControlInput
              type="text"
              id="mail-description"
              name="description"
              value={values.description}
              onChange={change("description")}
            />
          </Field>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Fields</span>
            {initial.mailFields.length === 0 ? (
              <span className="text-xs text-gray-500 dark:text-gray-400">This mail has no fields.</span>
            ) : (
              <div className="flex flex-wrap gap-2">
                {initial.mailFields.map((field) => (
                  <code
                    key={field}
                    className="rounded-full bg-gray-100 px-2 py-0.5 text-theme-xs font-medium text-gray-700 dark:bg-white/5 dark:text-white/80"
                  >
                    {`{{${field}}}`}
                  </code>
                ))}
              </div>
            )}
            <span className="text-xs text-gray-500 dark:text-gray-400">
              Each field is filled in when the mail is sent. Use them in the subject and in both
              contents.
            </span>
          </div>

          <Field label="Subject" htmlFor="mail-subject">
            <ControlInput
              type="text"
              id="mail-subject"
              name="subject"
              value={values.subject}
              onChange={change("subject")}
            />
          </Field>

          <Field label="HTML content" htmlFor="mail-html">
            <ControlInput
              type="html"
              id="mail-html"
              name="html"
              rows={16}
              highlights={highlights}
              value={values.html}
              onChange={change("html")}
            />
          </Field>

          <Field
            label="Text content"
            htmlFor="mail-text"
            description="For mail apps that do not show HTML. Leave empty to send HTML only."
          >
            <ControlInput
              type="textarea"
              id="mail-text"
              name="text"
              rows={8}
              value={values.text}
              onChange={change("text")}
            />
          </Field>

          <div className="flex items-center gap-3">
            <PrimaryAdminButton type="submit" disabled={pending || !dirty}>
              {pending ? "Saving..." : "Save"}
            </PrimaryAdminButton>
            {edited && (
              <AdminButton type="button" variant="danger" disabled={pending} onClick={onReset}>
                Reset to default
              </AdminButton>
            )}
            {(status.message || status.error) && (
              <span
                className={
                  status.error
                    ? "text-sm text-error-600 dark:text-error-400"
                    : "text-sm text-gray-500 dark:text-gray-400"
                }
              >
                {status.error ?? status.message}
              </span>
            )}
          </div>
        </div>
      </AdminCard>

      {/* Sticky, so the preview stays in view while the long form scrolls. */}
      <div className="flex min-w-0 flex-col gap-1.5 xl:sticky xl:top-0">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Preview</span>
        {/* Empty sandbox: no scripts, no forms, no same-origin access. */}
        <iframe
          title="HTML preview"
          sandbox=""
          srcDoc={values.html}
          className="h-[70vh] w-full rounded-2xl border border-gray-200 bg-white dark:border-gray-800"
        />
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  description,
  children,
}: {
  label: string;
  htmlFor: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-gray-700 dark:text-gray-400">
        {label}
      </label>
      {children}
      {description && <span className="text-xs text-gray-500 dark:text-gray-400">{description}</span>}
    </div>
  );
}
