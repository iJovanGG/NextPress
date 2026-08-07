// A compiled server action module, as the dispatcher loads it.
import { getRequestContext } from "../../../nextpress/request-store/requestStore";

export async function describeOrder(order, placedAt) {
  return {
    summary: `${order.count} x ${order.item}`,
    deliveredAt: new Date(placedAt.getTime() + 24 * 60 * 60 * 1000),
    userId: getRequestContext()?.user?.userId,
  };
}

export async function formEntries(form) {
  return [...form.entries()];
}

export async function labelledFormEntries(label, form) {
  return { label, entries: [...form.entries()] };
}

const gates = new Map();
const opened = new Set();

export async function waitForGate(gate) {
  if (opened.has(gate)) return gate;
  await new Promise((resolve) => gates.set(gate, resolve));
  return gate;
}

export async function failWithException() {
  const { ServerException } = await import("../../../nextpress/server-actions/ServerException");
  throw new ServerException("Out of stock", 409);
}

export async function failWithCode(code) {
  const { ServerException } = await import("../../../nextpress/server-actions/ServerException");
  throw new ServerException("Nothing here", code);
}

export async function failWithBug() {
  throw new Error("database password is hunter2");
}

export async function openGate(gate) {
  opened.add(gate);
  gates.get(gate)?.();
}

// A compiled handler reaches next/navigation through this global.
export async function callNotFound() {
  globalThis.__NEXT_NAVIGATION__.notFound();
}

export async function callForbidden() {
  globalThis.__NEXT_NAVIGATION__.forbidden();
}

export async function callUnauthorized() {
  globalThis.__NEXT_NAVIGATION__.unauthorized();
}

export async function callRedirect(url, replace) {
  const { redirect, RedirectType } = globalThis.__NEXT_NAVIGATION__;
  redirect(url, replace ? RedirectType.replace : RedirectType.push);
}

// Module state, so a test can see whether two callers share one module instance.
let count = 0;

export async function countCall() {
  count += 1;
  return count;
}
