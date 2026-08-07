"use server";

import { canCurrentUserUseBuilder } from "NextPress/guards/pageGuards";
import { readHeroiconLists, type HeroiconFile } from "./heroiconFiles";

export type IconListItem = HeroiconFile;

export interface IconList {
  outline: IconListItem[];
  solid: IconListItem[];
}

// Every icon of the library for the picker popup. It reads the files and keeps nothing: the
// browser keeps the list, and the icon registry holds only the icons that a page renders.
export async function getIconList(): Promise<IconList> {
  if (!(await canCurrentUserUseBuilder())) throw new Error("[nextpress] not authorised");

  return readHeroiconLists();
}
