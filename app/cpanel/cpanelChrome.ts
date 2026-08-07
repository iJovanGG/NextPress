import { redirect } from "next/navigation";
import { currentUser } from "NextPress/authentication/currentUser";
import {
  capabilityCheck,
  currentCapabilities,
} from "NextPress/authorization/capabilities";
import { findUserContactById } from "NextPress/db/queries/users";
import type { CpanelUser } from "NextPress/cpanel-components/UserMenu";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// What both cpanel frames show: the menu and the signed-in user. Checks the
// session itself, because Next.js renders the layouts in parallel and the
// cpanel layout's redirect may not have run yet.
export async function cpanelChrome() {
  const session = await currentUser();
  if (!session) redirect("/login");

  // Presentation only -- each page checks its own capability.
  const [caps, user] = await Promise.all([
    currentCapabilities(),
    findUserContactById(session.userId),
  ]);

  return {
    items: nextpressRegistries.adminMenu.menuFor(capabilityCheck(caps)),
    user: {
      id: session.userId,
      name: user?.name ?? "",
      email: user?.email ?? "",
    } satisfies CpanelUser,
  };
}
