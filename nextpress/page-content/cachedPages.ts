import { findPageById, findPublishedPageBySpecialType, type PageEntry } from "NextPress/db/queries/pages";
import { cachedPageContent } from "./pageContentCache";

// The page reads that rendering makes. The builder and the cpanel read the database directly.

export function cachedPageById(id: number): Promise<PageEntry | undefined> {
  return cachedPageContent(`page:${id}`, () => findPageById(id));
}

export function cachedPublishedPageBySpecialType(name: string): Promise<PageEntry | undefined> {
  return cachedPageContent(`special:${name}`, () => findPublishedPageBySpecialType(name));
}
