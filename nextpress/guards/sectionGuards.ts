import { currentUserCan } from "NextPress/authorization/capabilities";
import { CoreCapabilities } from "NextPress/authorization/capabilityKeys";

// One guard per cpanel section whose whole decision is a single capability, so
// each is currentUserCan under the name of the screen it gates. What that buys
// over calling currentUserCan inline is one place per section deciding which
// capability it is, for every page and action in that section.
//
// Boolean rather than the true | undefined the subject-taking guards return:
// there is no finer-grained permission to report, so there is nothing for
// undefined to distinguish itself from.
//
// Every page and every server action in these sections goes through one -- a
// server action is a public POST endpoint, and the cpanel layout's signed-in
// gate does not cover it.

export async function canCurrentUserManageOptions(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageOptions);
}

export async function canCurrentUserManageMenus(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageMenus);
}

// Activating an addon runs its code in this process.
export async function canCurrentUserManagePlugins(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManagePlugins);
}

export async function canCurrentUserManageTemplates(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageTemplates);
}

export async function canCurrentUserManageRolePageElementPermissions(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageRolePageElementPermissions);
}

export async function canCurrentUserManageMailTemplates(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageMailTemplates);
}

export async function canCurrentUserManageForms(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.ManageForms);
}

export async function canCurrentUserUseBuilderAssistant(): Promise<boolean> {
  return currentUserCan(CoreCapabilities.UseBuilderAssistant);
}
