import { notFound } from "next/navigation";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { listThemes } from "NextPress/addons/managers/listingManager";
import type { ThemeListing } from "NextPress/addons/types";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import ThemeActions from "./ThemeActions";
import UploadAddon from "NextPress/cpanel-components/UploadAddon";

// Every theme on disk. The active one first.
export default async function ThemesPage() {
  // notFound, not a 403, as the plugins screen does.
  if (!(await canCurrentUserManageOptions())) notFound();

  const listings = (await listThemes()).sort(
    (a, b) => Number(b.status === "active") - Number(a.status === "active")
  );

  return (
    <AdminPage
      title="Themes"
      actions={<UploadAddon type="theme" />}
      description={
        listings.length === 0
          ? "No themes found in nextpress/themes."
          : "One theme is active at a time. Activating another replaces it."
      }
    >
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {listings.map((listing) => (
          <ThemeCard key={listing.name} listing={listing} />
        ))}
      </ul>
    </AdminPage>
  );
}

function ThemeCard({ listing }: { listing: ThemeListing }) {
  const active = listing.status === "active";
  const border = active
    ? "border-brand-500 dark:border-brand-500"
    : "border-gray-200 dark:border-gray-800";

  return (
    <li
      className={`nextpress-theme-card flex flex-col overflow-hidden rounded-2xl border bg-white dark:bg-white/3 ${border}`}
    >
      <div className="aspect-video bg-gray-100 dark:bg-gray-800">
        {listing.hasScreenshot && (
          // Plain <img>: an admin-only file from disk, so next/image would
          // add an optimisation hop for nothing.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/cpanel/themes/screenshot/${encodeURIComponent(listing.name)}`}
            alt={`${listing.nameLabel} screenshot`}
            loading="lazy"
            className="size-full object-cover"
          />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-medium text-gray-800 dark:text-white/90">
            {listing.nameLabel}
            {listing.version && (
              <span className="ml-2 text-xs font-normal text-gray-500">v{listing.version}</span>
            )}
          </h2>
          {active && (
            <span className="shrink-0 rounded-full bg-success-50 px-2.5 py-0.5 text-theme-xs font-medium text-success-600 dark:bg-success-500/15 dark:text-success-500">
              active
            </span>
          )}
        </div>

        {listing.description && (
          <p className="text-sm text-gray-600 dark:text-gray-400">{listing.description}</p>
        )}

        <div className="mt-auto pt-2">
          <ThemeActions
            name={listing.name}
            active={active}
            onDisk={listing.kind === "disk"}
            offer={listing.offer}
          />
        </div>
      </div>
    </li>
  );
}
