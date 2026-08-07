import { notFound } from "next/navigation";
import AdminCard from "NextPress/cpanel-components/AdminCard";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import PurgeStylesheetCacheButton from "./PurgeStylesheetCacheButton";

export default async function PageBuilderOptionsPage() {
  if (!(await canCurrentUserManageOptions())) notFound();

  return (
    <AdminPage title="Page builder" description="Page builder settings.">
      <AdminCard
        className="max-w-3xl"
        title="Stylesheet cache"
        description="The builder keeps each stylesheet converted for the canvas. A purge makes it convert every stylesheet again on the next builder load."
      >
        <PurgeStylesheetCacheButton />
      </AdminCard>
    </AdminPage>
  );
}
