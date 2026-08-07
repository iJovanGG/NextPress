import { notFound } from "next/navigation";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import OptionsPage from "NextPress/cpanel-components/options/OptionsPage";
import type { OptionField } from "NextPress/cpanel-components/options/types";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { saveBasicOptions } from "./actions";
import { BASE_SITE_OPTION_FIELDS } from "./defaultOptions";

export default async function BasicOptionsPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManageOptions())) notFound();

  const fields: OptionField[] = await Promise.all(
    BASE_SITE_OPTION_FIELDS.map(async (field) => ({
      ...field,
      value: await getSiteOption(field.name, field.default),
    }))
  );

  return (
    <OptionsPage
      title="Options"
      description="Basic site settings."
      fields={fields}
      saveOptions={saveBasicOptions}
    />
  );
}
