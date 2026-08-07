// Separate from actions.ts because a "use server" module may only export async
// functions -- a type exported beside them is a build error.
export type UserActionResult = { ok: true } | { ok: false; error: string };

// `warning` is set when the user exists but the welcome mail failed.
export type CreateUserResult =
  | { ok: true; id: string; warning?: string }
  | { ok: false; error: string };

export type UserFormState = UserActionResult | undefined;
