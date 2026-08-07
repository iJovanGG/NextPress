import AdminMenu from "../AdminMenu";
import AdminHeader from "../AdminHeader";
import { SidebarBackdrop, SidebarProvider } from "../SidebarContext";
import { cpanelChrome } from "../cpanelChrome";
import { StylesheetLinks } from "NextPress/head/HeadTags";
import { RegistryStylesheetScope } from "NextPress/head/RegistryStylesheetScope";
import { cpanelRequestContext } from "NextPress/head/cpanelRequestContext";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Every cpanel screen but the page builder: the full sidebar and the top bar.
export default async function PanelLayout({ children }: LayoutProps<"/cpanel">) {
  const [{ items, user }, context] = await Promise.all([cpanelChrome(), cpanelRequestContext()]);
  const stylesheets = await nextpressRegistries.stylesheets.getStylesheets("cpanel", context);

  return (
    <SidebarProvider>
      {/* Not in the builder layout: addon CSS must not change the builder UI. */}
      <StylesheetLinks stylesheets={stylesheets} location="cpanel" />
      <RegistryStylesheetScope location="cpanel" />
      <AdminMenu items={items} />
      <SidebarBackdrop />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader user={user} />
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </SidebarProvider>
  );
}
