import { notFound } from "next/navigation";
import { currentUserCan } from "NextPress/authorization/capabilities";
import { listTermsPaged, termUrlPaths } from "NextPress/db/queries/terms";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { taxonomyHref, taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import {
  DEFAULT_TERM_SORT_KEY,
  routableSlug,
  toTermTableRows,
} from "./termTableRows";
import TermsTable from "./TermsTable";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { PrimaryAdminLink, SecondaryAdminLink } from "NextPress/cpanel-components/AdminButton";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const PER_PAGE = 20;

export default async function TermListPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;

  // notFound, not a 403: a screen you cannot reach should not confirm that the
  // taxonomy exists. The menu filters on the same capability.
  const taxonomy = await allowedTaxonomy(name, "manage");
  if (!taxonomy) notFound();

  const hasSettings = nextpressRegistries.taxonomies.taxonomyOptionsFor(taxonomy.name).length > 0;
  const sortKey = DEFAULT_TERM_SORT_KEY;
  const { listings, total } = await listTermsPaged({
    taxonomyName: taxonomy.name,
    sortKey,
    sortDirection: "asc",
    page: 1,
    perPage: PER_PAGE,
  });

  const taxonomySlug = routableSlug(taxonomy);
  const urlPaths = taxonomySlug === null ? undefined : await termUrlPaths(taxonomy, listings.map((listing) => listing.id));

  return (
    <AdminPage
      title={taxonomyLabel(taxonomy)}
      description={`${total} ${total === 1 ? "item" : "items"}.`}
      actions={
        <>
          {hasSettings && (
            <SecondaryAdminLink href={`${taxonomyHref(taxonomy.name)}/settings`}>Settings</SecondaryAdminLink>
          )}
          <PrimaryAdminLink href={`${taxonomyHref(taxonomy.name)}/new`}>Add New</PrimaryAdminLink>
        </>
      }
    >
      <TermsTable
        initialData={{
          rows: toTermTableRows(listings, sortKey, undefined, taxonomySlug, urlPaths),
          total,
        }}
        taxonomyName={taxonomy.name}
        defaultSortKey={sortKey}
        routable={taxonomySlug !== null}
        canEdit={await currentUserCan(taxonomy.capabilities.edit)}
        canDelete={await currentUserCan(taxonomy.capabilities.delete)}
      />
    </AdminPage>
  );
}
