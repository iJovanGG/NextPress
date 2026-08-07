import { notFound } from "next/navigation";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import AdminCard from "NextPress/cpanel-components/AdminCard";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import type { ThemeVariables } from "NextPress/theme-variables/variableFields";
import { saveThemeVariables } from "./actions";
import VariablesForm from "./VariablesForm";

const NO_VARIABLES: ThemeVariables = { colors: {}, typography: {} };

export default async function ThemeVariablesPage() {
  if (!(await canCurrentUserManageOptions())) notFound();

  const stored = await getSiteOption<ThemeVariables>(SiteOptionKeys.ThemeVariables, NO_VARIABLES);

  return (
    <AdminPage
      title="Variables"
      description="Site colors and text styles. A cleared value returns to its default."
    >
      <AdminCard>
        <VariablesForm initial={stored} addonColors={nextpressRegistries.colors.groups()} action={saveThemeVariables} />
      </AdminCard>
    </AdminPage>
  );
}
