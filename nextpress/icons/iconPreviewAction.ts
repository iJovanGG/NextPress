"use server";

import { canCurrentUserUseBuilder } from "NextPress/guards/pageGuards";
import { nextpressIcon } from "./nextpressIcon";

// The SVG code of one library icon, for the preview in the icon control. Empty for an unknown name.
export async function getIconPreview(name: string): Promise<string> {
  if (!(await canCurrentUserUseBuilder())) throw new Error("[nextpress] not authorised");

  return nextpressIcon({ name, width: 24, height: 24, color: "" });
}
