import { notFound } from "next/navigation";
import { canCurrentUserListMedia } from "NextPress/guards/mediaGuards";
import { listMediaPaged } from "NextPress/db/queries/media";
import MediaLibraryPanel from "./_components/MediaLibraryPanel";
import AdminPage from "NextPress/cpanel-components/AdminPage";

const PER_PAGE = 20;

export default async function MediaPage() {
  // notFound, not a 403: a screen you cannot reach should not confirm it
  // exists. The menu filters on the same capability.
  const access = await canCurrentUserListMedia();
  if (!access) notFound();

  // The unfiltered first page, matching the library's defaults -- it drops
  // these items the moment the URL asks for anything else.
  const { rows, total } = await listMediaPaged({
    authorId: access.visibility.authorId,
    sortKey: "createdAt",
    sortDirection: "desc",
    page: 1,
    perPage: PER_PAGE,
  });

  return (
    // No count here: it would be the server's, frozen, while the pager
    // below reports the library's own as uploads and deletes land.
    <AdminPage title="Media">
      <MediaLibraryPanel initialData={{ rows, total }} />
    </AdminPage>
  );
}
