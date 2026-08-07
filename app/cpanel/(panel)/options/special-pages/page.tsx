import { notFound } from "next/navigation";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import OptionsPage from "NextPress/cpanel-components/options/OptionsPage";
import type { OptionField } from "NextPress/cpanel-components/options/types";
import { listSpecialPageHolders } from "NextPress/db/queries/specialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { PERMANENT_REDIRECT_NOTE } from "NextPress/routing/permanentRedirectNote";
import { loadSpecialPageChoices, saveSpecialPages, searchSpecialPageChoices } from "./actions";

export default async function SpecialPagesOptionsPage() {
  if (!(await canCurrentUserManageOptions())) notFound();

  const declared = nextpressRegistries.specialPages.declared();
  const holders = await listSpecialPageHolders(declared.map((decl) => decl.name));

  const fields: OptionField[] = declared.map((decl) => {
    const holder = holders.find((entry) => entry.specialType === decl.name);

    return {
      type: "searchselect",
      name: decl.name,
      label: decl.label,
      // The chosen page moves to the fixed URL, and its old URL redirects there.
      ...(decl.staticRoute !== undefined && {
        description: `The chosen page moves to <strong>${decl.staticRoute}</strong>. ${PERMANENT_REDIRECT_NOTE}`,
      }),
      loadMore: loadSpecialPageChoices.bind(null, decl.name),
      search: searchSpecialPageChoices.bind(null, decl.name),
      value: holder?.option,
      placeholder: "No page",
      // "No page" is a list option, offered only where the type may lose its page.
      clearable: false,
    };
  });

  return (
    <OptionsPage
      title="Special pages"
      description="Choose the page that has each role on the site."
      fields={fields}
      saveOptions={saveSpecialPages}
    />
  );
}
