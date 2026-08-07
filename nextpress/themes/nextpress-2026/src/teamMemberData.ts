import { nextpressIcon } from "nextpress/exports";
import type { IconControlSetting } from "nextpress/exports";
import { SAFE_URL } from "./TeamMember";

export interface TeamMemberLink {
  svg: string;
  url: string;
  label: string;
}

export interface TeamMemberData {
  links: TeamMemberLink[];
}

function toLink(item: unknown): TeamMemberLink | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  const { icon, url, label } = item as Record<string, unknown>;
  if (typeof url !== "string" || !SAFE_URL.test(url)) return undefined;

  const svg = nextpressIcon(icon as IconControlSetting | undefined);
  if (svg === "") return undefined;
  return { svg, url, label: typeof label === "string" ? label : "" };
}

// The icon library reads files, so the custom links get their SVG code here on the server.
export async function loadTeamMember({ settings }: { settings: Record<string, unknown> }): Promise<TeamMemberData> {
  const items = Array.isArray(settings.links) ? settings.links : [];
  const links = items.map(toLink).filter((link) => link !== undefined);
  return { links };
}
