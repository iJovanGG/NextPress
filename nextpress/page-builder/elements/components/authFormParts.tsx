import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { typographyToCss } from "NextPress/components/input-controls/typography";
import type { FormHandle } from "NextPress/forms/shared/formHandles";

// The look that the sign-in form and the reset form share.

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="np-login mx-auto w-[32rem] max-w-[calc(100vw-3rem)] p-6">{children}</div>
  );
}

export function AuthHeading({
  title,
  description,
  typography,
}: {
  title: string;
  description: string;
  typography: unknown;
}) {
  return (
    <div className="mb-4">
      <h1
        className="text-lg font-semibold tracking-tight"
        style={typographyToCss(typography)}
      >
        {title}
      </h1>
      {description && <p className="mt-1 text-sm">{description}</p>}
    </div>
  );
}

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mt-3 inline-block text-sm hover:underline">
      {children}
    </Link>
  );
}

// The email as the user typed it, so the other view of the login element starts with it.
export function typedEmail(form: RefObject<FormHandle | null>): string {
  const email = form.current?.getControl("email").getValue();
  return typeof email === "string" ? email : "";
}
