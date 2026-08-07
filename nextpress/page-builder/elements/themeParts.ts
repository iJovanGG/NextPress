import type { ThemePart, ThemePartData } from "NextPress/registries/types/themes";
import { loadInitialData, type LoadDataContext } from "NextPress/page-builder/registry/dataLoader";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

async function partData(part: ThemePart, context: LoadDataContext): Promise<ThemePartData> {
  const initialData = part.loadData ? await loadInitialData(part.loadData, context) : undefined;

  return {
    script: part.clientRenderFile,
    stylesheet: part.stylesheet,
    props: initialData === undefined ? {} : { initialData },
  };
}

// Null when no theme is active or the theme has no header.
export async function loadHeaderData(context: LoadDataContext): Promise<ThemePartData | null> {
  const theme = nextpressRegistries.theme.active();
  if (!theme?.header) return null;

  return partData(theme.header, context);
}

export async function loadFooterData(context: LoadDataContext): Promise<ThemePartData | null> {
  const theme = nextpressRegistries.theme.active();
  if (!theme?.footer) return null;

  return partData(theme.footer, context);
}
