import BuilderMenu from "../BuilderMenu";
import { cpanelChrome } from "../cpanelChrome";
import { BuilderExitGuard } from "NextPress/page-builder/exitGuard";
import { RegistryStylesheetScope } from "NextPress/head/RegistryStylesheetScope";

// The page builder: no top bar, and a collapsed menu that opens over the page.
export default async function BuilderLayout({ children }: LayoutProps<"/cpanel">) {
  const { items, user } = await cpanelChrome();

  return (
    // The menu asks before leaving a page with unsaved changes.
    <BuilderExitGuard>
      {/* No location: the builder gets no addon stylesheets. */}
      <RegistryStylesheetScope />
      <BuilderMenu items={items} user={user} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
    </BuilderExitGuard>
  );
}
