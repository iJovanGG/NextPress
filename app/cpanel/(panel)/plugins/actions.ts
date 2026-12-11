"use server";

import { revalidatePath } from "next/cache";
import { cdnPurgeAllPages } from "NextPress/cdn/cdnTags";
import { canCurrentUserManagePlugins } from "NextPress/guards/sectionGuards";
import {
  activatePlugin,
  deactivatePlugin,
  reloadPlugin as reload,
} from "NextPress/addons/managers/addonManager";
import { deletePlugin as deleteInstalledPlugin } from "NextPress/addons/managers/deleteManager";
import { installPlugin } from "NextPress/addons/managers/installManager";
import { logAddonAction } from "NextPress/addons/logAddonAction";
import type { ActivationResult } from "NextPress/addons/types";

// Registries are per-process in-memory state, so the mutation and the render
// that follows must happen in the same process.

// Each of these ran on nothing but a POST before -- not even a session. A
// server action is a public endpoint, and activating an addon runs its code
// here, so every one is gated.
const denied = (name: string): ActivationResult => ({
  ok: false,
  name,
  error: "Not allowed.",
});

export async function activate(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManagePlugins())) return denied(name);

  const result = await activatePlugin(name);
  await logAddonAction("activate", "plugin", result.name, result.error);
  revalidatePath("/cpanel", "layout");
  await cdnPurgeAllPages();
  return result;
}

export async function deactivate(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManagePlugins())) return denied(name);

  const result = await deactivatePlugin(name);
  await logAddonAction("deactivate", "plugin", result.name, result.error);
  revalidatePath("/cpanel", "layout");
  await cdnPurgeAllPages();
  return result;
}

export async function install(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManagePlugins())) return denied(name);

  const result = await installPlugin(name);
  await logAddonAction("install", "plugin", result.name, result.error);
  revalidatePath("/cpanel", "layout");
  return result;
}

export async function deletePlugin(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManagePlugins())) return denied(name);

  const result = await deleteInstalledPlugin(name);
  await logAddonAction("delete", "plugin", result.name, result.error);
  revalidatePath("/cpanel", "layout");
  await cdnPurgeAllPages();
  return result;
}

export async function reloadPlugin(name: string): Promise<ActivationResult> {
  if (!(await canCurrentUserManagePlugins())) return denied(name);

  const result = await reload(name);
  await logAddonAction("reload", "plugin", result.name, result.error);
  revalidatePath("/cpanel", "layout");
  await cdnPurgeAllPages();
  return result;
}
