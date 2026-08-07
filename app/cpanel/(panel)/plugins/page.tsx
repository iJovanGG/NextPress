import { notFound } from "next/navigation";
import { canCurrentUserManagePlugins } from "NextPress/guards/sectionGuards";
import { listPlugins } from "NextPress/addons/managers/listingManager";
import type { AddonListing } from "NextPress/addons/types";
import PluginActions from "./PluginActions";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import UploadAddon from "NextPress/cpanel-components/UploadAddon";

// Everything on disk is listed, plus records whose folder has gone.
export default async function PluginsPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  if (!(await canCurrentUserManagePlugins())) notFound();

  const listings = await listPlugins();
  const missing = listings.filter((listing) => listing.kind === "missing").length;

  return (
    <AdminPage
      title="Plugins"
      actions={<UploadAddon type="plugin" />}
      description={
        listings.length === 0
          ? "No plugins found."
          : `${listings.length - missing} in nextpress/plugins` +
            (missing > 0 ? `, ${missing} missing from disk.` : ".")
      }
    >
      <ul className="flex flex-col gap-3">
        {listings.map((listing) => (
          <PluginCard key={listing.name} listing={listing} />
        ))}
      </ul>
    </AdminPage>
  );
}

function PluginCard({ listing }: { listing: AddonListing }) {
  // Missing is the loud state: the record says it runs, the code is not there.
  const border = listing.kind === "missing"
    ? "border-error-500 dark:border-error-500"
    : "border-gray-200 dark:border-gray-800";

  return (
    <li className={`rounded-2xl border bg-white p-5 dark:bg-white/3 ${border}`}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-medium text-gray-800 dark:text-white/90">
          {listing.nameLabel}
          {listing.version && (
            <span className="ml-2 text-xs font-normal text-gray-500">
              v{listing.version}
            </span>
          )}
        </h2>

        <StatusBadge listing={listing} />
      </div>

      {listing.description && (
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {listing.description}
        </p>
      )}

      {listing.kind === "missing" && (
        <p className="mt-2 text-sm text-error-600 dark:text-error-400">
          The folder of this plugin is missing from disk.
        </p>
      )}

      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500">
        <Detail label="Name" value={listing.name} />
      </dl>

      <PluginActions
        name={listing.name}
        status={listing.status}
        kind={listing.kind}
        offer={listing.offer}
      />
    </li>
  );
}

function badgeOf(listing: AddonListing): [string, string] {
  if (listing.kind === "missing") {
    return ["missing", "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500"];
  }
  if (listing.status === "active") {
    return ["active", "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500"];
  }
  return ["inactive", "bg-gray-100 text-gray-700 dark:bg-white/5 dark:text-white/80"];
}

function StatusBadge({ listing }: { listing: AddonListing }) {
  const [text, classes] = badgeOf(listing);

  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-theme-xs font-medium ${classes}`}>
      {text}
    </span>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1">
      <dt>{label}:</dt>
      <dd className="text-gray-700 dark:text-gray-300">{value}</dd>
    </div>
  );
}
