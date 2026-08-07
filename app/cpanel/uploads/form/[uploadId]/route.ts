import { notFound, redirect } from "next/navigation";
import { isLoggedIn } from "NextPress/authentication/currentUser";
import { canCurrentUserManageForms } from "NextPress/guards/sectionGuards";
import { presignPrivateDownload } from "NextPress/uploads/privateDownload";

// A private file of a form submission. The route checks the user, then sends the browser to a link
// that lives for a minute, so a copied link soon stops working.
const LINK_SECONDS = 60;

export async function GET(_request: Request, context: { params: Promise<{ uploadId: string }> }): Promise<Response> {
  if (!(await isLoggedIn())) redirect("/login");
  // 404, not 403: a user without the capability learns nothing about the file.
  if (!(await canCurrentUserManageForms())) notFound();

  const { uploadId } = await context.params;
  const url = await presignPrivateDownload(uploadId, "form", LINK_SECONDS);
  if (!url) notFound();

  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
}
