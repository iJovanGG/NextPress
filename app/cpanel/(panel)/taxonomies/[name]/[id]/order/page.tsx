import { notFound } from "next/navigation";
import { findTerm } from "NextPress/db/queries/terms";
import { listTermPagesForOrder } from "NextPress/db/queries/termPageOrder";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { taxonomyHref, taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { DEFAULT_ORDER_PAGE_SIZE } from "../../orderPageSizes";
import OrderPagesList from "./OrderPagesList";

export default async function OrderPagesPage({
  params,
}: {
  params: Promise<{ name: string; id: string }>;
}) {
  const { name, id } = await params;
  const taxonomy = await allowedTaxonomy(name, "edit");
  if (!taxonomy) notFound();

  const term = Number.isInteger(Number(id)) ? await findTerm(Number(id)) : undefined;
  if (term?.taxonomy !== taxonomy.name) notFound();

  const initial = await listTermPagesForOrder({ termId: term.id, page: 1, perPage: DEFAULT_ORDER_PAGE_SIZE });
  const pageTypes = taxonomy.pageTypes.map((type) => ({
    value: type,
    label: nextpressRegistries.pageTypes.get(type)?.label ?? type,
  }));

  return (
    <AdminPage
      back={{ href: taxonomyHref(taxonomy.name), label: taxonomyLabel(taxonomy) }}
      title={`Order pages: ${term.title}`}
    >
      <OrderPagesList taxonomyName={taxonomy.name} termId={term.id} pageTypes={pageTypes} initial={initial} />
    </AdminPage>
  );
}
