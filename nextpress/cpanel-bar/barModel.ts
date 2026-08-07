import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";
import { findUserContactById } from "NextPress/db/queries/users";
import type { CpanelUser } from "NextPress/cpanel-components/UserMenu";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { PageRequestContext, TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import type { TopbarItem } from "./topbarItemRegistry";

export interface CpanelBarData {
  user: CpanelUser;
  // Core's first, then each addon's, as the registry orders them.
  items: TopbarItem[];
}

// What the bar on a live page shows, or undefined when it shows no bar: a
// signed-out visitor and a user without cpanelAccess see the site as designed.
export async function cpanelBarFor(
  context: PageRequestContext | TaxonomyRequestContext
): Promise<CpanelBarData | undefined> {
  const viewer = context.user;
  if (!viewer?.caps.has(CoreCapabilities.CpanelAccess)) return undefined;

  const [contact, items] = await Promise.all([
    findUserContactById(viewer.userId),
    nextpressRegistries.topbarItems.resolve(context),
  ]);

  return {
    user: { id: viewer.userId, name: contact?.name ?? "", email: contact?.email ?? "" },
    items,
  };
}
