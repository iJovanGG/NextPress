import type * as React from "react";
import type * as ReactJsxRuntime from "react/jsx-runtime";
import type * as ReactDom from "react-dom";
import type { ElementRenderFn } from "NextPress/addon-runtime/componentRegistry";

type NextPressPushEntry = [string, () => ElementRenderFn];
type NextPressQueue = NextPressPushEntry[] | { push: (entry: NextPressPushEntry) => void };

declare global {
  // Turbopack's own chunk queue. A plain array until the runtime chunk swaps in
  // { push: registerChunk }. Internal, undocumented, no stability guarantee.
  var TURBOPACK: unknown[] | { push: (entry: unknown) => void } | undefined;
  // The compiled ClientSlot, published so a plugin server bundle can render a
  // real client boundary. See nextpress/addon-runtime/slot/clientSlotRef.ts.
  var __NEXTPRESS_CLIENT_SLOT__: unknown;
  // Maps a slot child's file to its bundle URL and stylesheet. A registry
  // lookup, so it is published rather than imported: the registries are host
  // state, and a plugin bundle that inlined them would carry a second copy.
  var __NEXTPRESS_CLIENT_BUNDLE__:
    | ((fileUrl: string) => { src: string; stylesheet?: string } | undefined)
    | undefined;
  // The RSC graph's React. A plugin server bundle resolves bare "react" without
  // the react-server condition, so it cannot obtain this instance itself.
  var __REACT_SERVER__: typeof React | undefined;
  // Client references of host components (next/link and others) by specifier, for serverOnly builds.
  var __NEXTPRESS_HOST_CLIENT_REFS__: Record<string, unknown> | undefined;
  // Keyed by each bundle's URL path. See addon-runtime/componentRegistry.ts.
  var __NEXTPRESS_ELEMENTS__: Record<string, ElementRenderFn> | undefined;
  // Promise per URL, cached so waitForElement keeps one identity.
  var __NEXTPRESS_PENDING_ELEMENTS__: Record<string, { promise: Promise<ElementRenderFn>; resolve: (fn: ElementRenderFn) => void }> | undefined;
  // The public media address, for NextpressMedia in an addon's browser bundle.
  var __NEXTPRESS_MEDIA_BASE_URL__: string | undefined;
  // The app router, published by the bootstrapper for the server action stub.
  var __NEXTPRESS_ROUTER__: import("next/dist/shared/lib/app-router-context.shared-runtime").AppRouterInstance | undefined;
  // True while the page builder canvas is mounted.
  var __NEXTPRESS_BUILDER__: boolean | undefined;
  // The site colors of the builder color picker. One promise, so two pickers cause one action call.
  var __NEXTPRESS_SITE_COLORS__: Promise<import("NextPress/components/input-controls/siteColors").SiteColor[]> | undefined;
  // The server actions of the host that a control calls, for the controls in an addon bundle. See scripts/lib/host-actions.mjs.
  var __NEXTPRESS_HOST_ACTIONS__: Pick<typeof import("NextPress/media/actions"), "fetchMedia" | "pickManyMedia" | "pickMedia" | "requestUpload"> &
    Pick<typeof import("NextPress/theme-variables/pickerColorsAction"), "getPickerColors"> &
    Pick<typeof import("NextPress/icons/iconPreviewAction"), "getIconPreview"> &
    Pick<typeof import("NextPress/icons/iconListAction"), "getIconList">;
  var __NEXTPRESS__: NextPressQueue;
  var __REACT__: typeof React;
  var __REACT_JSX_RUNTIME__: typeof ReactJsxRuntime;
  var __REACT_DOM__: typeof ReactDom;
  var __NEXT_NAVIGATION__: typeof import("next/navigation");
  var __NEXT_LINK__: typeof import("next/link").default;
  var __NEXT_DYNAMIC__: typeof import("next/dynamic").default;
  var __NEXT_IMAGE__: typeof import("next/image").default;
  var __NEXT_SCRIPT__: typeof import("next/script").default;
  var __NEXT_FORM__: typeof import("next/form").default;
}
