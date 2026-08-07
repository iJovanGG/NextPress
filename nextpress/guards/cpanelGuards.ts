import { currentUserCan } from "NextPress/authorization/capabilities";
import { currentUser } from "NextPress/authentication/currentUser";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";

// The one decision behind the cpanel gate, the login target and the bar on
// live pages. currentUserCan permits when it is given nothing and denies an
// unknown role, so the signed-out case is answered here first.
export async function canCurrentUserAccessCpanel(): Promise<boolean> {
  if (!(await currentUser())) return false;
  return currentUserCan(CoreCapabilities.CpanelAccess);
}
