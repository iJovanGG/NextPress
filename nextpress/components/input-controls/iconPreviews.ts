import type { IconList } from "NextPress/icons/iconListAction";

// What the controls of this tab keep, so the builder calls an action once for each thing it needs.
// Promises, so a second control that asks while the first call runs waits for the same call.
declare global {
  var __NEXTPRESS_ICON_PREVIEWS__: Map<string, Promise<string>> | undefined;
  var __NEXTPRESS_ICON_LIST__: Promise<IconList> | undefined;
}

async function readIconPreview(name: string): Promise<string> {
  // Loaded here, so a form outside the builder does not pull in the action.
  const { getIconPreview } = await import("NextPress/icons/iconPreviewAction");
  return getIconPreview(name);
}

export function loadIconPreview(name: string): Promise<string> {
  const previews = (globalThis.__NEXTPRESS_ICON_PREVIEWS__ ??= new Map());

  let preview = previews.get(name);
  if (preview === undefined) {
    preview = readIconPreview(name).catch((error) => {
      previews.delete(name);
      throw error;
    });
    previews.set(name, preview);
  }
  return preview;
}

// An icon that the author picked from the list needs no call for its preview.
export function keepIconPreview(name: string, svg: string): void {
  const previews = (globalThis.__NEXTPRESS_ICON_PREVIEWS__ ??= new Map());
  previews.set(name, Promise.resolve(svg));
}

async function readIconList(): Promise<IconList> {
  const { getIconList } = await import("NextPress/icons/iconListAction");
  return getIconList();
}

// The list is read once for the tab. A failed read is not kept, so the next open tries again.
export function loadIconList(): Promise<IconList> {
  globalThis.__NEXTPRESS_ICON_LIST__ ??= readIconList().catch((error) => {
    globalThis.__NEXTPRESS_ICON_LIST__ = undefined;
    throw error;
  });
  return globalThis.__NEXTPRESS_ICON_LIST__;
}
