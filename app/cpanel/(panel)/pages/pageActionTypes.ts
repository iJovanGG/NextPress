// Separate from deleteActions.ts because a "use server" module may only export
// async functions -- a type exported beside them is a build error.
export type PageActionResult = { ok: true } | { ok: false; error: string };
