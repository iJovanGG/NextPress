import { nextpressIcon } from "NextPress/icons/nextpressIcon";
import type { IconControlSetting } from "NextPress/components/input-controls/types";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";

export interface IconData {
  // The SVG code of the icon, or "" when there is no icon to show.
  svg: string;
}

// The icon library reads files, so the element gets its SVG code from the server.
export const loadIconData: CoreDataLoader = async ({ settings }): Promise<IconData> => {
  return { svg: nextpressIcon(settings.icon as IconControlSetting | undefined) };
};
