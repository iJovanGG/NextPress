"use server";

import { revalidatePath } from "next/cache";
import { cdnPurgeAllPages } from "NextPress/cdn/cdnTags";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { activateTheme, reloadTheme } from "NextPress/addons/managers/addonManager";
import { deleteTheme as deleteInstalledTheme } from "NextPress/addons/managers/deleteManager";
import { installTheme } from "NextPress/addons/managers/installManager";
import { logAddonAction } from "NextPress/addons/logAddonAction";
import type { ActivationResult } from "NextPress/addons/types";

// Gated like the plugin actions: activating a theme runs its code here.
const denied = (name: string): ActivationResult => ({
  ok: false,
  name,
  error: "Not allowed.",
});

export async function activate(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManageOptions())) return denied(name);

  const result = await activateTheme(name);
  await logAddonAction("activate", "theme", result.name, result.error);
  revalidatePath("/", "layout");
  await cdnPurgeAllPages();
  return result;
}

export async function install(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManageOptions())) return denied(name);

  const result = await installTheme(name);
  await logAddonAction("install", "theme", result.name, result.error);
  revalidatePath("/", "layout");
  return result;
}

export async function deleteTheme(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManageOptions())) return denied(name);

  const result = await deleteInstalledTheme(name);
  await logAddonAction("delete", "theme", result.name, result.error);
  revalidatePath("/", "layout");
  await cdnPurgeAllPages();
  return result;
}

export async function reload(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManageOptions())) return denied(name);

  const result = await reloadTheme(name);
  await logAddonAction("reload", "theme", result.name, result.error);
  revalidatePath("/", "layout");
  await cdnPurgeAllPages();
  return result;
}
