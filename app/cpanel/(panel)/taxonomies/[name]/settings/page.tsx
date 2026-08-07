import { notFound } from "next/navigation";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { getStoredTaxonomyOptions } from "NextPress/taxonomies/taxonomyOptionValues";
import { taxonomyHref, taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import TaxonomySettingsForm from "./TaxonomySettingsForm";

export default async function TaxonomySettingsPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  const taxonomy = await allowedTaxonomy(name, "manage");
  if (!taxonomy) notFound();

  const optionFields = nextpressRegistries.taxonomies.taxonomyOptionsFor(taxonomy.name);
  if (optionFields.length === 0) notFound();

  return (
    <AdminPage
      back={{ href: taxonomyHref(taxonomy.name), label: taxonomyLabel(taxonomy) }}
      title={`${taxonomy.label ?? taxonomyLabel(taxonomy)} settings`}
    >
      <TaxonomySettingsForm
        taxonomyName={taxonomy.name}
        optionFields={optionFields}
        stored={await getStoredTaxonomyOptions(taxonomy.name)}
      />
    </AdminPage>
  );
}
