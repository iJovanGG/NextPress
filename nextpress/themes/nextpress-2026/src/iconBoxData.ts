import { nextpressIcon } from "nextpress/exports";
import type { IconControlSetting } from "nextpress/exports";

export interface IconBoxData {
  svg: string;
}

export async function loadIconBox({ settings }: { settings: Record<string, unknown> }): Promise<IconBoxData> {
  return { svg: nextpressIcon(settings.icon as IconControlSetting | undefined) };
}
