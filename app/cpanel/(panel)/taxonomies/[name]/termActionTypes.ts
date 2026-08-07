// Separate from actions.ts because a "use server" module may only export
// async functions.
export type TermActionResult = { ok: true; id: number } | { ok: false; error: string };

export type MoveActionResult = { ok: true } | { ok: false; error: string };
