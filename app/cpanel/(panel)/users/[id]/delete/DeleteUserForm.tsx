"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DangerAdminButton } from "NextPress/cpanel-components/AdminButton";
import { deleteUser } from "../../actions";
import { inputClasses } from "NextPress/components/input-controls/types";

const FIELD = inputClasses("regular");

export default function DeleteUserForm({
  userId,
  userName,
  inheritors,
}: {
  userId: string;
  userName: string;
  inheritors: { value: string; label: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [inheritorId, setInheritorId] = useState(inheritors[0]?.value ?? "");
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    startTransition(async () => {
      const result = await deleteUser(userId, inheritorId);
      if (result.ok) {
        router.push("/cpanel/users");
        return;
      }
      setError(result.error);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm">
        {`Everything ${userName} authored or uploaded passes to the user you pick.`}
      </p>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-400">Reassign data to</span>
        <select
          value={inheritorId}
          onChange={(event) => setInheritorId(event.target.value)}
          className={FIELD}
        >
          {inheritors.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
      )}

      <div className="flex items-center gap-3">
        <DangerAdminButton
          type="button"
          onClick={submit}
          disabled={pending || !inheritorId}
        >
          {pending ? "Deleting..." : "Delete user"}
        </DangerAdminButton>
        <Link
          href="/cpanel/users"
          className="text-sm text-gray-500 hover:underline"
        >
          Cancel
        </Link>
      </div>
    </div>
  );
}
