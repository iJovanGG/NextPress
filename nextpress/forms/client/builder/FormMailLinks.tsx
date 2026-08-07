import Link from "next/link";
import { confirmationMailName, hasConfirmationMail, hasNotifyMail, notifyMailName } from "../../shared/formMailNames";
import type { FormOptions } from "../../shared/formOptions";

function templateHref(name: string): string {
  return `/cpanel/mail-templates/${encodeURIComponent(name)}`;
}

// The options are the saved ones: a template exists only after the save.
export default function FormMailLinks({ formId, options }: { formId: number; options: FormOptions }) {
  const links: { label: string; href: string }[] = [];
  if (hasNotifyMail(options)) links.push({ label: "Edit the notify mail", href: templateHref(notifyMailName(formId)) });
  if (hasConfirmationMail(options)) {
    links.push({ label: "Edit the confirmation mail", href: templateHref(confirmationMailName(formId)) });
  }

  if (links.length === 0) return null;

  return (
    <div className="space-y-2 px-4 pb-4">
      {links.map(({ label, href }) => (
        <Link key={href} href={href} className="block text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400">
          {label}
        </Link>
      ))}
    </div>
  );
}
