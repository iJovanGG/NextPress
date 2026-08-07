"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { PrimaryAdminButton } from "NextPress/cpanel-components/AdminButton";
import { changeUserPassword, saveUserProfile, saveUserRole } from "../actions";
import type { UserActionResult } from "../userActionTypes";
import { inputClasses } from "NextPress/components/input-controls/types";
import AdminCard from "NextPress/cpanel-components/AdminCard";

const FIELD = inputClasses("regular");

export default function EditUserForms({
  userId,
  name,
  email,
  passwordNeedsCurrent,
  roleName,
  roles,
  roleIsActive,
}: {
  userId: string;
  name: string;
  email: string;
  passwordNeedsCurrent: boolean;
  roleName: string;
  // Absent when the viewer cannot promote, which hides the form entirely.
  roles?: { name: string; label: string }[];
  roleIsActive: boolean;
}) {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="flex flex-col gap-6">
        <ProfileForm userId={userId} name={name} email={email} />
        {roles && (
          <RoleForm
            userId={userId}
            roleName={roleName}
            roles={roles}
            roleIsActive={roleIsActive}
          />
        )}
      </div>
      <PasswordForm userId={userId} needsCurrent={passwordNeedsCurrent} />
    </div>
  );
}

function RoleForm({
  userId,
  roleName,
  roles,
  roleIsActive,
}: {
  userId: string;
  roleName: string;
  roles: { name: string; label: string }[];
  roleIsActive: boolean;
}) {
  const [state, formAction] = useActionState<UserActionResult | undefined, FormData>(
    saveUserRole,
    undefined
  );
  const [dirty, setDirty] = useState(false);

  return (
    <AdminCard title="Role">
      <form
        action={formAction}
        onChange={() => setDirty(true)}
        key={userId}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="userId" value={userId} />

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Role</span>
          <select name="roleName" defaultValue={roleName} className={FIELD}>
            {/* The current role, when its addon is gone: without it the select
                could not show what they hold, and they could never be moved. */}
            {!roleIsActive && (
              <option value={roleName}>{roleName} (inactive)</option>
            )}
            {roles.map((role) => (
              <option key={role.name} value={role.name}>
                {role.label}
              </option>
            ))}
          </select>
        </label>

        {!roleIsActive && (
          <p className="text-sm text-warning-600 dark:text-warning-500">
            This role is not registered by any active addon, user is prevented from sign
            in.
          </p>
        )}

        <Actions state={state} dirty={dirty} label="Save role" />
      </form>
    </AdminCard>
  );
}

function ProfileForm({
  userId,
  name,
  email,
}: {
  userId: string;
  name: string;
  email: string;
}) {
  const [state, formAction] = useActionState<UserActionResult | undefined, FormData>(
    saveUserProfile,
    undefined
  );
  const [dirty, setDirty] = useState(false);

  return (
    <AdminCard title="Profile">
      <form
        action={formAction}
        onChange={() => setDirty(true)}
        // Remounts when the subject changes, so the inputs take the new defaults.
        key={userId}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="userId" value={userId} />

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Name</span>
          <input name="name" defaultValue={name} required className={FIELD} />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Email</span>
          <input
            name="email"
            type="email"
            defaultValue={email}
            required
            className={FIELD}
          />
        </label>

        <Actions state={state} dirty={dirty} label="Save profile" />
      </form>
    </AdminCard>
  );
}

function PasswordForm({
  userId,
  needsCurrent,
}: {
  userId: string;
  needsCurrent: boolean;
}) {
  const [state, formAction] = useActionState<UserActionResult | undefined, FormData>(
    changeUserPassword,
    undefined
  );
  const [dirty, setDirty] = useState(false);

  return (
    <AdminCard title="Password">
      <form
        action={formAction}
        onChange={() => setDirty(true)}
        key={userId}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="userId" value={userId} />

        {needsCurrent && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Current password</span>
            <input
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
              className={FIELD}
            />
          </label>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-400">New password</span>
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className={FIELD}
          />
        </label>

        <Actions state={state} dirty={dirty} label="Change password" />
      </form>
    </AdminCard>
  );
}

function Actions({
  state,
  dirty,
  label,
}: {
  state: UserActionResult | undefined;
  dirty: boolean;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <SaveButton dirty={dirty} label={label} />
      {state && (
        <span
          className={
            state.ok
              ? "text-sm text-gray-500 dark:text-gray-400"
              : "text-sm text-error-600 dark:text-error-400"
          }
        >
          {state.ok ? "Saved." : state.error}
        </span>
      )}
    </div>
  );
}

// Its own component: useFormStatus reports the state of the form it renders
// inside, so the component owning the form cannot read it.
function SaveButton({ dirty, label }: { dirty: boolean; label: string }) {
  const { pending } = useFormStatus();

  return (
    <PrimaryAdminButton type="submit" disabled={pending || !dirty}>
      {pending ? "Saving..." : label}
    </PrimaryAdminButton>
  );
}
