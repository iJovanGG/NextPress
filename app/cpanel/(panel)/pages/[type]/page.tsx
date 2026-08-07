import { notFound } from "next/navigation";
import { listPagesPaged } from "NextPress/db/queries/pages";
import { toPageTableRows } from "../pageList";
import { canCurrentUserListPageType } from "NextPress/guards/pageGuards";
import PagesTable from "../PagesTable";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { PrimaryAdminLink } from "NextPress/cpanel-components/AdminButton";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const PER_PAGE = 20;

export default async function PageTypeListPage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;

  const declaration = nextpressRegistries.pageTypes.get(type);
  if (!declaration) notFound();

  // notFound, not a 403: a screen you cannot reach should not confirm that the
  // type exists. The menu filters on the same capability.
  const access = await canCurrentUserListPageType(declaration.name);
  if (!access) notFound();

  const label =
    declaration.pluralLabel ?? declaration.label ?? declaration.name;

  // The unfiltered first page, matching the table's defaults -- AdminTable
  // drops these rows the moment the URL asks for anything else. 
  const { entries, total } = await listPagesPaged({
    scopes: [{ pageType: declaration.name, visibility: access.visibility }],
    sortDirection: "desc",
    page: 1,
    perPage: PER_PAGE,
  });

  return (
    <AdminPage
      title={label}
      description={`${total} ${total === 1 ? "entry" : "entries"}.`}
      actions={
        <PrimaryAdminLink href={`/cpanel/page/builder?type=${declaration.name}`}>
          Add New
        </PrimaryAdminLink>
      }
    >
      <PagesTable
        initialData={{ rows: toPageTableRows(entries), total }}
        pageType={declaration.name}
      />
    </AdminPage>
  );
}
