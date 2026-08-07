import { notFound } from "next/navigation";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import OptionsPage from "NextPress/cpanel-components/options/OptionsPage";
import type { OptionField } from "NextPress/cpanel-components/options/types";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { saveSeoOptions } from "./actions";
import { SEO_SITE_OPTION_FIELDS } from "./defaultOptions";

export default async function SeoOptionsPage() {
  if (!(await canCurrentUserManageOptions())) notFound();

  const fields: OptionField[] = await Promise.all(
    SEO_SITE_OPTION_FIELDS.map(async (field) => ({
      ...field,
      value: await getSiteOption(field.name, field.default),
    }))
  );

  return (
    <OptionsPage
      title="SEO"
      description="Site-wide settings for search engines and shared links."
      fields={fields}
      saveOptions={saveSeoOptions}
    />
  );
}
