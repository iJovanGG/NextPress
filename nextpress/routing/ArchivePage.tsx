import type { RenderContext } from "NextPress/page-builder/PageRenderer";
import { composeArchive } from "NextPress/templates/composeArchive";
import { archiveRequestFields } from "./archiveRequestFields";
import type { ArchiveTarget } from "./resolveRoute";
import RenderedPage from "./RenderedPage";

export default async function ArchivePage({
  archive,
  path,
  params,
  searchParams,
}: {
  archive: ArchiveTarget;
  path: string;
  params: RenderContext["params"];
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const fields = await archiveRequestFields(archive);

  return (
    <RenderedPage
      page={{ compose: () => composeArchive(archive.taxonomy.name), pageStylesheet: null }}
      requestFields={() => fields}
      path={path}
      params={params}
      searchParams={searchParams}
    />
  );
}
