import type { Metadata } from "next";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("not-found", "Not found");
}

// Shown when the not-found type shows nothing, as when its default file is broken.
function NotFoundText() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p>The page that you want does not exist.</p>
    </main>
  );
}

// Renders in place, so the URL and the 404 status stay.
export default async function NotFound() {
  const special = await renderSpecialPage("not-found", {});
  return special ?? <NotFoundText />;
}
