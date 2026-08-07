import { notFound } from "next/navigation";
import { findTerm, listTermChoices } from "NextPress/db/queries/terms";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { taxonomyHref, taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import TermForm from "../TermForm";
import AdminPage from "NextPress/cpanel-components/AdminPage";

export default async function EditTermPage({
  params,
}: {
  params: Promise<{ name: string; id: string }>;
}) {
  const { name, id } = await params;
  const taxonomy = await allowedTaxonomy(name, "edit");
  if (!taxonomy) notFound();

  const term = Number.isInteger(Number(id)) ? await findTerm(Number(id)) : undefined;
  if (term?.taxonomy !== taxonomy.name) notFound();

  return (
    <AdminPage
      back={{ href: taxonomyHref(taxonomy.name), label: taxonomyLabel(taxonomy) }}
      title={`Edit ${term.title}`}
    >
      <TermForm
        taxonomyName={taxonomy.name}
        listHref={taxonomyHref(taxonomy.name)}
        id={term.id}
        routable={taxonomy.routable}
        initial={{ title: term.title, slug: term.slug, parentId: term.parentId, options: term.options }}
        optionFields={nextpressRegistries.taxonomies.optionsFor(taxonomy.name)}
        parents={await listTermChoices(taxonomy.name)}
      />
    </AdminPage>
  );
}
