import { collectElementIds, hasRegion } from "NextPress/documents/regions";
import { loadRenderArchiveLayout } from "./loadArchiveLayout";
import { layoutStylesheet } from "./loadTemplates";
import type { ComposedPage } from "./composePage";

// An archive layout is a full tree: no region content is spliced into it.
export async function composeArchive(taxonomyName: string): Promise<ComposedPage> {
  const loaded = await loadRenderArchiveLayout(taxonomyName);

  return {
    tree: loaded.content,
    elements: collectElementIds(loaded.content).sort(),
    hasLayout: loaded.content.length > 0,
    hasRegion: hasRegion(loaded.content),
    dormantContent: {},
    layoutStylesheet: layoutStylesheet(loaded),
    ...(loaded.templateName !== undefined && { templateName: loaded.templateName }),
  };
}
