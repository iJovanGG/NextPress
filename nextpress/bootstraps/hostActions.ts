// The server actions that a control in an addon bundle calls. Each loads on its first call, so
// publishing them imports no server code. Keep in step with scripts/lib/host-actions.mjs.

type MediaActions = typeof import("NextPress/media/actions");

export const hostActions: typeof globalThis.__NEXTPRESS_HOST_ACTIONS__ = {
  fetchMedia: async (...args: Parameters<MediaActions["fetchMedia"]>) => (await import("NextPress/media/actions")).fetchMedia(...args),
  pickMedia: async (...args: Parameters<MediaActions["pickMedia"]>) => (await import("NextPress/media/actions")).pickMedia(...args),
  pickManyMedia: async (...args: Parameters<MediaActions["pickManyMedia"]>) => (await import("NextPress/media/actions")).pickManyMedia(...args),
  requestUpload: async (...args: Parameters<MediaActions["requestUpload"]>) => (await import("NextPress/media/actions")).requestUpload(...args),
  getPickerColors: async () => (await import("NextPress/theme-variables/pickerColorsAction")).getPickerColors(),
  getIconList: async () => (await import("NextPress/icons/iconListAction")).getIconList(),
  getIconPreview: async (name: string) => (await import("NextPress/icons/iconPreviewAction")).getIconPreview(name),
};
