import { findStoredArchiveLayouts, findStoredLayouts, type StoredLayout } from "NextPress/db/queries/templates";
import { cachedPageContent } from "./pageContentCache";

export function cachedStoredLayouts(targets: string[]): Promise<StoredLayout[]> {
  const key = `layouts:${JSON.stringify([...targets].sort())}`;
  return cachedPageContent(key, () => findStoredLayouts(targets));
}

export function cachedStoredArchiveLayouts(names: string[]): Promise<StoredLayout[]> {
  const key = `archives:${JSON.stringify([...names].sort())}`;
  return cachedPageContent(key, () => findStoredArchiveLayouts(names));
}
