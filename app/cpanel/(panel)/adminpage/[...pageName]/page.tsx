import { createElement } from "react";
import { notFound } from "next/navigation";
import AdminPageRenderer from "NextPress/cpanel-components/AdminPageRenderer";
import { bootstrapClientSlot } from "NextPress/addon-runtime/slot/slotBootstrap";
import AddonStylesheet from "NextPress/addon-runtime/slot/AddonStylesheet";
import { currentUserCan } from "NextPress/authorization/capabilities";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Every addon admin page: /cpanel/adminpage/<addon>/<path>.

export async function generateMetadata(
  props: PageProps<"/cpanel/adminpage/[...pageName]">
) {
  const { pageName } = await props.params;
  const match = nextpressRegistries.adminPages.match(pageName);
  return { title: match?.page.title ?? "Admin" };
}

export default async function AddonAdminPage(
  props: PageProps<"/cpanel/adminpage/[...pageName]">
) {
  const { pageName } = await props.params;
  const match = nextpressRegistries.adminPages.match(pageName);

  if (!match) notFound();

  // notFound, not a 403: a page you cannot reach should not confirm it exists.
  if (!(await currentUserCan(match.page.capability))) notFound();

  const searchParams = await props.searchParams;

  // Publishes the client reference a serverOnly page's ClientSlot stub renders,
  // plus the RSC React it builds that element with.
  bootstrapClientSlot();

  const stylesheet = match.page.stylesheet;

  // A serverOnly page runs in the RSC graph -- async, free to read the db -- so
  // it is rendered directly rather than through the client renderer. It ships
  // no bundle of its own; the client children it names load theirs.
  if (match.page.serverOnly) {
    const serverFile = match.page.serverRenderFile;
    const ServerPage = serverFile ? await nextpressRegistries.ssrComponents.load(serverFile) : undefined;
    return (
      <div className="p-6">
        {stylesheet && <AddonStylesheet href={stylesheet} />}
        {ServerPage ? (
          createElement(ServerPage, { params: match.params, searchParams })
        ) : (
          <p>Failed to load {match.page.title ?? match.page.key}.</p>
        )}
      </div>
    );
  }

  const src = match.page.clientRenderFile;

  return (
    <div className="p-6">
      {stylesheet && <AddonStylesheet href={stylesheet} />}
      {src && (
        <>
          <link rel="preload" as="script" href={src} />
          <script src={src} async />
          <AdminPageRenderer src={src} params={match.params} searchParams={searchParams} />
        </>
      )}
    </div>
  );
}
