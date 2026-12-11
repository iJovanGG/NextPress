import { notFound } from "next/navigation";
import AdminCard from "NextPress/cpanel-components/AdminCard";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import { missingCdnPurgeEnv } from "NextPress/cdn/cdnPurgeConfig";
import { countCdnPurgeActions, getLastCdnPurgeRequestAt } from "NextPress/db/queries/cdnPurgeActions";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import PurgeCdnButton from "./PurgeCdnButton";

function formatTime(time: Date | undefined): string {
  if (time === undefined) return "No request yet";
  return `${time.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

export default async function CdnOptionsPage() {
  if (!(await canCurrentUserManageOptions())) notFound();

  const missing = missingCdnPurgeEnv();
  const [queued, lastRequest] = await Promise.all([countCdnPurgeActions(), getLastCdnPurgeRequestAt()]);

  return (
    <AdminPage title="CDN" description="The Cloudflare cache in front of the site.">
      <AdminCard title="Status">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-gray-500 dark:text-gray-400">CDN purge</dt>
          <dd>{missing.length === 0 ? "On" : `Off. Set ${missing.join(", ")}.`}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Queued purges</dt>
          <dd>{queued}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Last request to Cloudflare</dt>
          <dd>{formatTime(lastRequest)}</dd>
        </dl>
      </AdminCard>
      <AdminCard
        title="Purge everything"
        description="Clears the whole Cloudflare cache: pages, addon files, build files and images. A change to a page or a theme already purges the pages it affects."
      >
        <PurgeCdnButton disabled={missing.length > 0} />
      </AdminCard>
    </AdminPage>
  );
}
