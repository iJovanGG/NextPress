import { currentUserCan } from "NextPress/authorization/capabilities";
import { canCurrentUserEditPage } from "NextPress/guards/pageGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { taxonomyHref } from "NextPress/taxonomies/taxonomyRegistry";
import { ALL_TARGET_TYPES_MARK, type TopbarItemDeclaration } from "./topbarItemRegistry";

// Only the guard decides: the author's own page, another author's page and a
// published page each have their own capability.
const editPage: TopbarItemDeclaration["process"] = async (context) => {
  const page = "page" in context ? context.page : undefined;
  if (page?.id === undefined) return undefined;
  if (!(await canCurrentUserEditPage(page))) return undefined;

  const label = nextpressRegistries.pageTypes.get(page.pageType)?.label ?? page.pageType;
  return { label: `Edit ${label}`, href: `/cpanel/page/builder?page=${page.id}` };
};

// The root has no term to edit.
const editTerm: TopbarItemDeclaration["process"] = async (context) => {
  if (!("taxonomyRoot" in context) || context.taxonomyRoot) return undefined;

  const taxonomy = nextpressRegistries.taxonomies.get(context.taxonomyName);
  if (!taxonomy || !(await currentUserCan(taxonomy.capabilities.edit))) return undefined;

  return { label: "Edit term", href: `${taxonomyHref(taxonomy.name)}/${context.termId}` };
};

export const CORE_TOPBAR_ITEMS: TopbarItemDeclaration[] = [
  { name: "edit-page", targetType: ALL_TARGET_TYPES_MARK, process: editPage },
  { name: "edit-term", targetType: ALL_TARGET_TYPES_MARK, process: editTerm },
];
