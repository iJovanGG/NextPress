import { notFound } from "next/navigation";
import { canCurrentUserManageTemplates } from "NextPress/guards/sectionGuards";
import {
  listTemplates,
  toTemplateTableRows,
} from "NextPress/templates/templateList";
import TemplatesTable from "./TemplatesTable";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export default async function TemplatesPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageTemplates())) notFound();

  const rows = toTemplateTableRows(await listTemplates());
  const sources = nextpressRegistries.pageTypes.templateSources();

  return (
    <AdminPage
      title="Templates"
      description={
        <>
          {rows.length} template{rows.length === 1 ? "" : "s"} from{" "}
          {sources.length} source{sources.length === 1 ? "" : "s"}.
        </>
      }
    >
      <TemplatesTable rows={rows} sources={sources} />
    </AdminPage>
  );
}
