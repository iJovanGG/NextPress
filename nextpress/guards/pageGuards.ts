import type { PageEntry, PageVisibility } from "NextPress/db/queries/pages";
import { currentUser } from "NextPress/authentication/currentUser";
import { capabilityName } from "NextPress/authorization/capabilityNames.mjs";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The page guards: one per screen, each the whole decision for that screen and
// for the server action behind it. undefined means "404 this" -- a page you
// cannot open should not confirm it exists.
//
// Absorbs what were authorization/pageCapabilities.ts (the stem rules) and
// authorization/currentUserPageCapabilities.ts (the session reads). The two
// were split so the rules could be tested without a database; they are joined
// here and the tests mock the session instead, which has the side benefit of
// resolving the real capability names rather than hand-written sets.

// The primitives a page type generates. Spelled out rather than derived from
// capabilityNames.mjs's CAPABILITY_STEMS, which is untyped and would widen to
// string -- and a widened stem is a silent denial instead of a compile error.
// The two lists are the one place this module duplicates the .mjs; a stem
// added to either alone is caught by the test noted in BACKLOG.
export type CapabilityStem =
  | "edit"
  | "edit_others"
  | "edit_published"
  | "publish"
  | "delete"
  | "delete_others"
  | "delete_published";

// A stem asked of one page type resolves to that type's own capability name --
// core's included, and an undeclared type falls back to core pages.
function stemOf(stem: CapabilityStem, pageTypeName: string): string {
  return capabilityName(stem, nextpressRegistries.pageTypes.capabilityTypeOf(pageTypeName));
}

// The page fields these guards read. Narrower than PageEntry, so a caller may pass
// anything carrying these three.
export type PageSubject = Pick<PageEntry, "pageType" | "authorId" | "status">;

export interface PageTypeListAccess {
  // What the list query may see, resolved from the same primitives the
  // per-page checks use -- so the list and the screens it links to agree
  // about what exists.
  visibility: PageVisibility;
}

export async function canCurrentUserListPageType(
  pageTypeName: string
): Promise<PageTypeListAccess | undefined> {
  const user = await currentUser();
  if (!user) return undefined;

  const on = (stem: CapabilityStem) =>
    nextpressRegistries.roles.can(user.userRole, stemOf(stem, pageTypeName));

  if (!on("edit")) return undefined;

  return {
    visibility: { authorId: on("edit_others") ? undefined : user.userId },
  };
}

export interface PageCreateAccess {
  // Publishing on first save is its own primitive, so the builder can hide the
  // status control rather than failing the save.
  canPublish: boolean;
  // The author a created page takes. Returned so the builder does not read the
  // session a second time for it.
  authorId: string;
}

// No subject: there is no page yet, only a type.
export async function canCurrentUserCreatePageOfType(
  pageTypeName: string
): Promise<PageCreateAccess | undefined> {
  const user = await currentUser();
  if (!user) return undefined;

  const on = (stem: CapabilityStem) =>
    nextpressRegistries.roles.can(user.userRole, stemOf(stem, pageTypeName));

  if (!on("edit")) return undefined;

  return { canPublish: on("publish"), authorId: user.userId };
}

export interface PageEditAccess {
  // Moving a draft to published is its own primitive: editing a page does not
  // entitle you to put it on the public site.
  canPublish: boolean;
}

// Editing is three questions, not one: may you edit this type at all, is it
// yours or may you take others', and is it published. Resolved here so no call
// site can answer two of the three and think it is done.
export async function canCurrentUserEditPage(
  page: PageSubject | undefined
): Promise<PageEditAccess | undefined> {
  if (!page) return undefined;

  const user = await currentUser();
  if (!user) return undefined;

  const on = (stem: CapabilityStem) =>
    nextpressRegistries.roles.can(user.userRole, stemOf(stem, page.pageType));

  if (!on("edit")) return undefined;
  if (page.authorId !== user.userId && !on("edit_others")) return undefined;
  if (page.status === "published" && !on("edit_published")) return undefined;

  return { canPublish: on("publish") };
}

// The same shape over the delete primitives. Trashing a published page is its
// own permission, since it takes the page off the public site.
export async function canCurrentUserDeletePage(
  page: PageSubject | undefined
): Promise<true | undefined> {
  if (!page) return undefined;

  const user = await currentUser();
  if (!user) return undefined;

  const on = (stem: CapabilityStem) =>
    nextpressRegistries.roles.can(user.userRole, stemOf(stem, page.pageType));

  if (!on("delete")) return undefined;
  if (page.authorId !== user.userId && !on("delete_others")) return undefined;
  if (page.status === "published" && !on("delete_published")) return undefined;

  return true;
}

// Permanent deletion, which a trashed page reaches. The published-ness that
// gated the trashing is gone by then -- the page's status is "trash" -- so only
// ownership decides, and restore always lands on draft rather than
// republishing.
export async function canCurrentUserPurgePage(
  page: Pick<PageEntry, "pageType" | "authorId"> | undefined
): Promise<true | undefined> {
  if (!page) return undefined;

  const user = await currentUser();
  if (!user) return undefined;

  const on = (stem: CapabilityStem) =>
    nextpressRegistries.roles.can(user.userRole, stemOf(stem, page.pageType));

  if (!on("delete")) return undefined;
  if (page.authorId !== user.userId && !on("delete_others")) return undefined;

  return true;
}

// Whether the caller may edit any declared type at all -- the gate the
// builder's element loaders and the simulation picker share. One session read
// however many types are declared.
export async function canCurrentUserUseBuilder(): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;

  return nextpressRegistries.pageTypes.declared().some((pageType) =>
    nextpressRegistries.roles.can(user.userRole, stemOf("edit", pageType.name))
  );
}
