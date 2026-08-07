"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { createUser } from "../actions";
import type { CreateUserResult } from "../userActionTypes";
import { inputClasses } from "NextPress/components/input-controls/types";

const FIELD = inputClasses("regular");

export default function NewUserForm({
  roles,
}: {
  roles: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [state, formAction] = useActionState<CreateUserResult | undefined, FormData>(
    createUser,
    undefined
  );

  // The uncontrolled inputs hold their own values; this only gates the button.
  const [dirty, setDirty] = useState(false);

  // A warning stays on screen, so the admin sees that the mail failed.
  useEffect(() => {
    if (state?.ok && !state.warning) router.push(`/cpanel/users/${state.id}`);
  }, [state, router]);

  return (
    <form
      action={formAction}
      onChange={() => setDirty(true)}
      className="flex flex-col gap-5"
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Name</span>
        <input name="name" required className={FIELD} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Email</span>
        <input name="email" type="email" required className={FIELD} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Password</span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          className={FIELD}
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Role</span>
        <select name="roleName" required defaultValue="" className={FIELD}>
          <option value="" disabled>
            Choose a role
          </option>
          {roles.map((role) => (
            <option key={role.value} value={role.value}>
              {role.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2">
        <input name="sendWelcome" type="checkbox" defaultChecked className="size-4 accent-brand-500" />
        <span className="text-sm text-gray-700 dark:text-gray-400">Send welcome mail</span>
      </label>

      {state?.ok && state.warning && (
        <p className="text-sm text-warning-700 dark:text-warning-400">
          User created. {state.warning}{" "}
          <Link
            href={`/cpanel/users/${state.id}`}
            className="text-brand-500 hover:underline dark:text-brand-400"
          >
            Open the user
          </Link>
        </p>
      )}

      <div className="flex items-center gap-3">
        <SaveButton dirty={dirty} />
        {state && !state.ok && (
          <span className="text-sm text-error-600 dark:text-error-400">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}

// Its own component: useFormStatus reports the state of the form it renders
// inside, so the component owning the form cannot read it.
function SaveButton({ dirty }: { dirty: boolean }) {
  const { pending } = useFormStatus();

  return (
    <PrimaryAdminButton type="submit" disabled={pending || !dirty}>
      {pending ? "Creating..." : "Create user"}
    </PrimaryAdminButton>
  );
}
