import { currentUser } from "NextPress/authentication/currentUser";
import type { AddonType } from "NextPress/addons/types";

// One line per admin action on an addon. It runs in the server action, which is
// where the user is known; the managers do not know it.
export async function logAddonAction(
  action: string,
  type: AddonType,
  name: string | undefined,
  error: string | undefined
): Promise<void> {
  const user = await currentUser();
  const who = user?.userId ?? "unknown user";
  const target = name === undefined ? type : `${type} "${name}"`;
  const outcome = error === undefined ? "ok" : `failed -- ${error}`;

  console.log(`[nextpress] addons: ${who} ${action} ${target} -- ${outcome}`);
}
