import { notFound } from "next/navigation";
import { listTermChoices } from "NextPress/db/queries/terms";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { taxonomyHref, taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import TermForm from "../TermForm";
import AdminPage from "NextPress/cpanel-components/AdminPage";

export default async function NewTermPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  const taxonomy = await allowedTaxonomy(name, "manage");
  if (!taxonomy) notFound();

  return (
    <AdminPage
      back={{ href: taxonomyHref(taxonomy.name), label: taxonomyLabel(taxonomy) }}
      title={`Add ${taxonomy.label ?? taxonomyLabel(taxonomy)} Term`}
    >
      <TermForm
        taxonomyName={taxonomy.name}
        listHref={taxonomyHref(taxonomy.name)}
        initial={{ title: "", slug: "", parentId: null, options: {} }}
        optionFields={nextpressRegistries.taxonomies.optionsFor(taxonomy.name)}
        parents={await listTermChoices(taxonomy.name)}
      />
    </AdminPage>
  );
}
