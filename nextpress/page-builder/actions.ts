"use server";
import { currentUser, type CachedSession } from "NextPress/authentication/currentUser";

import { revalidatePath } from "next/cache";
import { purgeCdnMenus, purgeCdnPageLists, purgeCdnUrlTrees } from "NextPress/cdn/cdnTags";
import { isCdnPurgeOn, purgeWaitSeconds } from "NextPress/cdn/cdnPurgeConfig";

import { loadOptions } from "NextPress/page-builder/registry/optionsLoader";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";
import { simulatedPageRequestContext } from "./builder-stylesheets/simulatedRequest";
import { generateUserContext } from "NextPress/authorization/userContext";
import type { SettingOption } from "NextPress/page-builder/element-settings/settingsTypes";
import { elementSettings } from "./elements/settings";
import { elementInitialData, type ElementDataResult } from "./elements/elementInitialData";
import { contentToStore, hasRegion, nodesOf, type DormantContent, type RegionContent } from "NextPress/documents/regions";
import {
  checkSlug,
  createPageDocument,
  generateSlug,
  PublishRuleError,
  readPage,
  updatePageDocument,
  type PageDocumentData,
  type SlugAvailability,
} from "./canvas/storage";
import type { CanvasNode } from "NextPress/documents/tree";
import { composePage } from "NextPress/templates/composePage";
import { layoutLabel } from "NextPress/templates/layoutLabel";
import { loadLayout } from "NextPress/templates/loadTemplates";
import {
  deletePageStylesheet,
  pageStyleSettings,
  pageStylesheetFor,
  PageStylesheetError,
  type PageStylesheet,
  uploadPageStylesheet,
  withPageStylesheet,
} from "./pageStylesheet";
import type { StyleMap } from "NextPress/documents/styleMap";
import { findPageStyleSettings } from "NextPress/db/queries/pages";
import { findUserRoleById, listUsersPaged } from "NextPress/db/queries/users";
import { canCurrentUserListUsers } from "NextPress/guards/userGuards";
import { PUBLISH_NOT_ALLOWED, TRASHED_PAGE_ERROR } from "NextPress/guards/pageTypeGuards";
import { SIMULATION_USERS_PER_PAGE, type SimulationUser } from "./simulationUsers";
import { blockedElementsError } from "NextPress/page-builder/blockedElements";
import { invalidFilterError } from "NextPress/filters/invalidFilterError";
import { newPageStart } from "NextPress/templates/newPageStart";
import type { PageStatus } from "NextPress/db/schema/pages";
import { CORE_PAGE_TYPE, type PageMeta } from "NextPress/registries/types/pageTypes";
import { URL_PARENT_OPTION } from "NextPress/page-types/commonPageOptions";
import {
  canCurrentUserCreatePageOfType,
  canCurrentUserEditPage,
  canCurrentUserUseBuilder,
} from "NextPress/guards/pageGuards";
import {
  mergePageOptions,
  PageOptionError,
} from "NextPress/page-types/pageOptionValues";
import type { DbExecutor } from "NextPress/db/client";
import { isUniqueViolation } from "NextPress/db/isUniqueViolation";
import { forbiddenPageSlugs } from "NextPress/helpers/forbiddenSlugs";
import {
  findCanonicalRoute,
  findPageTypeRootId,
  pageRouteUrls,
  savePageRoute,
  type PageRouteParent,
  type SavedPageRoute,
} from "NextPress/db/queries/routes";
import { findTerm, listTermOptions, type TermOption } from "NextPress/db/queries/terms";
import {
  listPageTermOptions,
  listPageTerms,
  replacePageTerms,
  termIdsOfTaxonomy,
} from "NextPress/db/queries/pageTerms";
import { purgeMenus } from "NextPress/menus/menuCache";
import { pageContentTransaction } from "NextPress/page-content/pageContentNotify";
import { unpublishPage } from "NextPress/page-content/unpublishPage";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import {
  fallbackPageTaxTargetType,
  pageTargetType,
  pageTaxTargetType,
  taxonomyTargetType,
} from "NextPress/routing/routeTypes";
import { taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import type { MultiSelectPage } from "NextPress/components/input-controls/types";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { clearSpecialType, mergeMoves, NO_MOVE, setSpecialType, SpecialPageRefusal } from "NextPress/special-pages/assignSpecialPage";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { specialPageDefault } from "NextPress/special-pages/specialPageDefault";
import type { PageDefaults } from "./pageDefaults";
import {
  fixedUrlLockError,
  protectedPageError,
  registeredSpecialType,
  registeredStaticRoute,
  specialTypeView,
  type SpecialTypeView,
} from "NextPress/special-pages/specialPageProtection";
import { staticRouteSlug } from "NextPress/special-pages/specialPageRegistry";

export async function getElementInitialData(
  elementId: string,
  settings: Record<string, unknown> = {},
  // What the canvas is editing and who it is simulating, neither of which this
  // request has of its own to read.
  simulated?: SimulatedPageContext
): Promise<ElementDataResult> {
  return elementInitialData(elementId, settings, simulated?.user?.userId, async () =>
    simulated ? simulatedPageRequestContext(simulated) : { requestId: crypto.randomUUID(), data: {} }
  );
}

// Logs a render error the builder caught in the browser, so it reaches the server log.
export async function reportElementFailure(
  elementId: string,
  nodeKey: string,
  message: string,
  stack: string
): Promise<void> {
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  console.error(`[nextpress] element "${elementId}" (${nodeKey}) threw: ${message}
${stack}`);
}

// Takes an element id and setting key, never a path: the loader source is read
// from the registered element, keeping the reachable set closed.
export async function loadSettingOptions(
  elementId: string,
  settingKey: string,
  args: Record<string, unknown> = {}
): Promise<SettingOption[]> {
  // Loud on a missing session, per BACKLOG.md: an empty list would look like an
  // empty table rather than a refusal.
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  const field = elementSettings(elementId)?.find(
    (setting) => setting.key === settingKey
  );

  if (!field || field.type !== "select") return [];

  return loadOptions(field.options, args);
}

// The page option counterpart: the source is read from the registered page
// option, found by its type and key.
export async function loadPageOptionChoices(
  pageType: string,
  optionKey: string,
  args: Record<string, unknown> = {}
): Promise<SettingOption[]> {
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  const { ungrouped, groups } = nextpressRegistries.pageTypes.optionsFor(pageType);
  const field = [...ungrouped, ...groups.flatMap((group) => group.fields)].find(
    (option) => option.key === optionKey
  );

  if (!field || field.type !== "select") return [];

  return loadOptions(field.options, args);
}

// One page of a taxonomy's terms for the page settings' term select.
export async function loadTermChoices(
  pageType: string,
  taxonomyName: string,
  search: string,
  page: number
): Promise<MultiSelectPage<TermOption>> {
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  const taxonomy = nextpressRegistries.taxonomies.get(taxonomyName);
  if (!taxonomy?.pageTypes.includes(pageType) || !Number.isInteger(page) || page < 1) {
    return { options: [], hasMore: false };
  }

  return listTermOptions(taxonomy, { search, page });
}

// The simulation picker's two lists. Both gate like the loaders above: the
// builder is the only caller, and a page editor is who may use it.
export async function listSimulationRoles(): Promise<
  { name: string; label: string }[]
> {
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  return nextpressRegistries.roles.list();
}

// One list page of the users who hold the role, for the picker's user search.
// `allowed` is false when ListUsers was revoked after the builder opened, so the modal can say why.
export async function searchSimulationUsers(
  roleName: string,
  text: string,
  page: number
): Promise<{ allowed: boolean; users: SimulationUser[]; total: number }> {
  if (!(await canCurrentUserUseBuilder())) throw new Error("[nextpress] not authorised");
  if (!(await canCurrentUserListUsers())) return { allowed: false, users: [], total: 0 };

  const listing = await listUsersPaged({
    roleName,
    search: text,
    page,
    perPage: SIMULATION_USERS_PER_PAGE,
    sortKey: "name",
    sortDirection: "asc",
  });

  return {
    allowed: true,
    users: listing.rows.map(({ id, name, email }) => ({ id, name, email })),
    total: listing.total,
  };
}

// The capabilities a role holds, resolved when the picker commits. Guarded
// again rather than trusting the list call: a server action is a public POST
// endpoint of its own.
export async function resolveSimulationRole(
  roleName: string,
  userId?: string
): Promise<NonNullable<SimulatedPageContext["user"]> | undefined> {
  // Loud on a missing session, per BACKLOG.md: the guard reports a signed-out
  // caller and an unauthorised one alike, so the throw stays at the call site.
  if (!(await canCurrentUserUseBuilder())) {
    throw new Error("[nextpress] not authorised");
  }

  // Checked separately because generateUserContext holds nothing for an
  // unknown role, and the picker reports failure on undefined.
  if (!nextpressRegistries.roles.capsFor(roleName)) return undefined;

  // Undefined when the chosen user is unknown, holds another role, or the caller
  // may not see users.
  if (userId) {
    if (!(await canCurrentUserListUsers())) return undefined;
    if ((await findUserRoleById(userId)) !== roleName) return undefined;
  }

  // Every holder of a role has the same capabilities, so the user id only names
  // who is simulated. Without one, the simulation is of the role itself.
  const context = generateUserContext(userId ?? "", roleName);
  return { ...context, caps: [...context.caps] };
}

// A term whose route a page's url hangs under, instead of its type root.
function urlParentIdOf(meta: PageMeta): number | undefined {
  const value = meta[URL_PARENT_OPTION];
  return typeof value === "number" ? value : undefined;
}

// Adds the url parent to the submitted meta, which mergePageOptions then maps
// through the hidden core option like any other value.
function withUrlParentTermId(
  meta: PageMeta | undefined,
  termId: number | null | undefined
): PageMeta | undefined {
  if (termId === undefined) return meta;
  return { ...meta, [URL_PARENT_OPTION]: termId };
}

// The new term must be of a registered, routable taxonomy that lists the page's
// type, and both the new and the old term need the taxonomy's assign
// capability. An old term of an inactive taxonomy is not checked: its
// capabilities are not registered. Core pages sit at the root and take none.
// That the term is one of the page's is checked apart, on every save.
async function urlParentChangeError(
  termId: unknown,
  previousTermId: unknown,
  pageType: string
): Promise<string | undefined> {
  if (typeof previousTermId === "number") {
    const previous = await findTerm(previousTermId);
    if (
      previous &&
      nextpressRegistries.taxonomies.get(previous.taxonomy) &&
      !(await allowedTaxonomy(previous.taxonomy, "assign"))
    ) {
      return "You cannot change this page's url parent.";
    }
  }

  if (termId === undefined || termId === null) return undefined;
  if (pageType === CORE_PAGE_TYPE) return "Pages cannot have a url parent.";
  if (typeof termId !== "number") return "That url parent is not available.";

  const term = await findTerm(termId);
  const taxonomy = term && nextpressRegistries.taxonomies.get(term.taxonomy);
  if (!taxonomy?.routable || !taxonomy.pageTypes.includes(pageType)) {
    return "That url parent is not available.";
  }
  if (!(await allowedTaxonomy(taxonomy.name, "assign"))) {
    return "You cannot assign that url parent.";
  }
  return undefined;
}

// Only publishing writes a route. An unpublished page keeps its records, and the
// resolver 404s it. A core page sits at the root; any other type's page hangs
// off its type's root, or off its url parent term's route with a fallback record
// under the type root. A term with no route (deleted since) counts as none.
async function savePageRoutes(
  page: PageDocumentData,
  createRedirectRoute: boolean,
  executor: DbExecutor
): Promise<SavedPageRoute> {
  if (page.status !== "published") {
    return { menuNames: [], urls: await pageRouteUrls(page.pageType, page.id, executor) };
  }

  const typeRoot: PageRouteParent = {
    parentId:
      page.pageType === CORE_PAGE_TYPE
        ? null
        : await findPageTypeRootId(page.pageType, executor),
    targetType: pageTargetType(page.pageType),
  };

  const termId = urlParentIdOf(page.meta);
  const term = termId === undefined ? undefined : await findTerm(termId, executor);
  const termRoute =
    term && (await findCanonicalRoute(taxonomyTargetType(term.taxonomy), term.id, executor));

  const [canonical, fallback] =
    term && termRoute
      ? [
        { parentId: termRoute.id, targetType: pageTaxTargetType(page.pageType, term.taxonomy) },
        {
          parentId: typeRoot.parentId,
          targetType: fallbackPageTaxTargetType(page.pageType, term.taxonomy),
        },
      ]
      : [typeRoot, null];
  const staticRoute = registeredStaticRoute(page);

  return savePageRoute(
    page.pageType,
    page.id,
    staticRoute === undefined ? page.slug : staticRouteSlug(staticRoute),
    page.title,
    canonical,
    fallback,
    createRedirectRoute,
    executor
  );
}

// A page change also moves the items of the menus that link to it.
async function revalidateUrls(moves: { urls: string[]; menuNames: string[] }): Promise<void> {
  for (const url of moves.urls) revalidatePath(`/${url}`);
  await purgeCdnUrlTrees(moves.urls);
  await purgeCdnMenus(moves.menuNames);
}

// The stored document with its special type as the builder shows it.
export type SavedPageDocument = Omit<PageDocumentData, "specialType"> & SpecialTypeView;

function savedPageDocument(page: PageDocumentData): SavedPageDocument {
  const { specialType, ...document } = page;
  return { ...document, ...specialTypeView({ specialType }) };
}

// A refused special type still stores the content: `specialTypeError` says why.
export type SavePageResult =
  | { ok: true; page: SavedPageDocument; specialTypeError?: string }
  | { ok: false; error: string };

// The posted type, "" for a clear, or undefined when this save does not change it.
async function requestedSpecialType(input: SavePageInput, pageType: string): Promise<string | undefined> {
  if (input.specialType === undefined || pageType !== CORE_PAGE_TYPE) return undefined;
  if (!(await canCurrentUserManageOptions())) return undefined;
  return input.specialType;
}

async function writeSpecialType(pageId: number, requested: string, executor: DbExecutor): Promise<SavedPageRoute> {
  if (requested === "") return clearSpecialType(pageId, executor);
  return setSpecialType(pageId, requested, executor);
}

// Runs after the content is stored.
// The content is stored, so the message says so: the builder keeps the chosen type for the next save.
function refusedTypeResult(page: PageDocumentData, message: string): SavePageResult {
  return { ok: true, page: savedPageDocument(page), specialTypeError: message };
}

async function saveSpecialType(input: SavePageInput, page: PageDocumentData): Promise<SavePageResult> {
  const requested = await requestedSpecialType(input, page.pageType);
  if (requested === undefined) return { ok: true, page: savedPageDocument(page) };

  const label = nextpressRegistries.specialPages.get(requested)?.label;
  if (label !== undefined && page.status !== "published") {
    return refusedTypeResult(page, `The content is saved, but the page must be published to become the ${label} page.`);
  }

  try {
    const moved = await pageContentTransaction(async (tx) => {
      const written = await writeSpecialType(page.id, requested, tx);
      await recordMenuInvalidation(tx, written.menuNames);
      return written;
    });
    purgeMenus(moved.menuNames);
    await revalidateUrls(moved);
    const storedType = requested === "" ? undefined : requested;
    return { ok: true, page: savedPageDocument({ ...page, specialType: storedType }) };
  } catch (error) {
    if (!(error instanceof SpecialPageRefusal)) throw error;
    return refusedTypeResult(page, `The content is saved. ${error.message}`);
  }
}

// The page's terms, keyed by taxonomy name. Only a changed taxonomy is checked
// and written; the others keep their stored records.
async function resolvePageTerms(
  submitted: Record<string, number[]> | undefined,
  pageType: string,
  stored: { id: number; taxonomy: string }[]
): Promise<
  { changed: Record<string, number[]>; termIds: Set<number> } | { error: string }
> {
  const changed: Record<string, number[]> = {};

  for (const [name, ids] of Object.entries(submitted ?? {})) {
    const taxonomy = nextpressRegistries.taxonomies.get(name);
    if (!taxonomy?.pageTypes.includes(pageType)) {
      return { error: "That taxonomy is not available." };
    }
    if (!Array.isArray(ids) || ids.some((id) => !Number.isInteger(id))) {
      return { error: "That term is not available." };
    }

    const wanted = [...new Set(ids)];
    const current = stored.filter((term) => term.taxonomy === name).map((term) => term.id);
    if (wanted.length === current.length && wanted.every((id) => current.includes(id))) {
      continue;
    }

    if (!(await allowedTaxonomy(name, "assign"))) {
      return { error: `You cannot assign ${taxonomyLabel(taxonomy)}.` };
    }
    if ((await termIdsOfTaxonomy(name, wanted)).length !== wanted.length) {
      return { error: "That term is not available." };
    }
    changed[name] = wanted;
  }

  const termIds = new Set([
    ...stored.filter((term) => !(term.taxonomy in changed)).map((term) => term.id),
    ...Object.values(changed).flat(),
  ]);
  return { changed, termIds };
}

// A url parent of an active taxonomy must be one of the page's terms. One of an
// inactive taxonomy, or one deleted since, is left alone.
async function urlParentTermError(
  urlParentId: unknown,
  termIds: Set<number>
): Promise<string | undefined> {
  if (typeof urlParentId !== "number" || termIds.has(urlParentId)) return undefined;

  const term = await findTerm(urlParentId);
  if (term && nextpressRegistries.taxonomies.get(term.taxonomy)) {
    return "The url parent must be one of the page's terms.";
  }
  return undefined;
}

export interface SavePageInput {
  id?: number;
  content: RegionContent;
  // The Style and Advanced tab values. Entries for nodes not in `content` are dropped.
  styleSettings?: StyleMap;
  title: string;
  slug: string;
  status: PageStatus;
  // Create only: a page's type is fixed once its record exists.
  pageType?: string;
  meta?: PageMeta;
  // The term whose route the page's url hangs under. Null clears it;
  // undefined keeps the stored one.
  urlParentId?: number | null;
  // Term ids keyed by taxonomy name. A taxonomy left out keeps its terms.
  terms?: Record<string, number[]>;
  // Leaves the old URL as a redirect to the new one, when a published page's
  // slug changes (R9). Ignored otherwise.
  createRedirectRoute?: boolean;
  // Absent keeps the special type, a name sets or changes it, and "" clears it.
  // Read only for a user with manage_options on a core page.
  specialType?: string;
}

// The meta to store: the submitted values merged into the stored ones, and a
// url parent change refused when it is not allowed. Throws PageOptionError for
// an invalid option value.
async function resolvePageMeta(
  input: SavePageInput,
  pageType: string,
  stored: PageMeta,
  termIds: Set<number>
): Promise<{ meta: PageMeta } | { error: string }> {
  const meta = mergePageOptions(
    pageType,
    stored,
    withUrlParentTermId(input.meta, input.urlParentId)
  );

  // Checked on a change only: the modal sends the stored value back, and a
  // stored parent stays while its taxonomy is inactive.
  const urlParentId = meta[URL_PARENT_OPTION];
  const previousUrlParentId = stored[URL_PARENT_OPTION];
  if (urlParentId !== previousUrlParentId) {
    const error = await urlParentChangeError(urlParentId, previousUrlParentId, pageType);
    if (error) return { error };
  }

  const error = await urlParentTermError(urlParentId, termIds);
  if (error) return { error };

  return { meta };
}

// A page with a fixed url keeps its slug and parent route; a blank slug counts
// as unchanged.
function changesFixedUrl(
  input: SavePageInput,
  existing: { slug: string; meta: PageMeta; specialType?: string }
): boolean {
  if (registeredStaticRoute(existing) === undefined) return false;

  const slug = input.slug.trim();
  const slugChanged = slug !== "" && slug !== existing.slug;
  const parentChanged =
    input.urlParentId !== undefined &&
    input.urlParentId !== (existing.meta[URL_PARENT_OPTION] ?? null);
  return slugChanged || parentChanged;
}

async function slugToSave(
  input: SavePageInput,
  title: string,
  pageType: string,
  id: number | undefined,
  existing: { slug: string; specialType?: string } | undefined
): Promise<string> {
  if (existing && registeredStaticRoute(existing) !== undefined) return existing.slug;
  if (input.slug.trim() === "") return generateSlug(title, pageType, id);
  return input.slug.trim();
}

function submittedDocument(input: SavePageInput): { content: RegionContent; styleSettings: StyleMap } {
  return { content: input.content, styleSettings: pageStyleSettings(input.styleSettings, input.content) };
}

// A layout with no region keeps the stored content, and the stored styles of it.
function savedDocument(
  layout: CanvasNode[],
  stored: { content: RegionContent; styleSettings: StyleMap },
  input: SavePageInput
): { content: RegionContent; styleSettings: StyleMap } {
  const content = contentToStore(layout, stored.content, input.content);
  const styles = hasRegion(layout) ? input.styleSettings : stored.styleSettings;
  return { content, styleSettings: pageStyleSettings(styles, content) };
}

// Who saves, the stored page and the page type, with the publish right of the access.
interface SaveAccess {
  user: CachedSession;
  existing?: PageDocumentData;
  pageType: string;
  canPublish: boolean;
}

// One guard per question, and each carries whether publishing is allowed -- so
// the transition is answered by the access already resolved.
async function saveAccess(input: SavePageInput): Promise<SaveAccess | { error: string }> {
  const user = await currentUser();
  if (!user) return { error: "Not signed in." };

  if (input.id !== undefined) {
    const existing = await readPage(input.id);
    if (!existing) return { error: "That page no longer exists." };

    const edit = await canCurrentUserEditPage(existing);
    if (!edit) return { error: "You cannot edit that page." };
    return { user, existing, pageType: existing.pageType, canPublish: edit.canPublish };
  }

  const declaration = nextpressRegistries.pageTypes.get(input.pageType ?? CORE_PAGE_TYPE);
  if (!declaration) return { error: "That page type is not available." };

  const create = await canCurrentUserCreatePageOfType(declaration.name);
  if (!create) return { error: "You cannot create pages of that type." };
  return { user, pageType: declaration.name, canPublish: create.canPublish };
}


function leavesPublished(input: SavePageInput, existing: PageDocumentData): boolean {
  return input.status !== "published" && input.status !== existing.status;
}

// A trashed page, a special page that must stay published or keep its URL, or a publish without the right.
function statusRefusal(input: SavePageInput, { existing, canPublish }: SaveAccess): string | undefined {
  if (existing?.status === "trash") return TRASHED_PAGE_ERROR;

  const protectedError = existing && leavesPublished(input, existing) ? protectedPageError(existing) : undefined;
  if (protectedError) return protectedError;

  const keptUrlError = existing && changesFixedUrl(input, existing) ? fixedUrlLockError(existing) : undefined;
  if (keptUrlError) return keptUrlError;

  if (input.status === "published" && existing?.status !== "published" && !canPublish) {
    return PUBLISH_NOT_ALLOWED;
  }
  return undefined;
}

function isReservedSlug(slug: string, { existing, pageType }: SaveAccess): boolean {
  if (slug === existing?.slug) return false;
  return forbiddenPageSlugs(nextpressRegistries.specialPages.staticRouteSlugs(), pageType).has(slug);
}

// What the save writes, after every check of the submitted values.
interface PreparedDocument {
  content: RegionContent;
  styleSettings: StyleMap;
  meta: PageMeta;
  stylesheet: PageStylesheet | undefined;
  // Term ids keyed by taxonomy name, for the taxonomies that changed.
  changedTerms: Record<string, number[]>;
}

async function storedDocument(existing: PageDocumentData): Promise<{ content: RegionContent; styleSettings: StyleMap }> {
  const styleSettings = (await findPageStyleSettings(existing.id)) ?? {};
  return { content: existing.content, styleSettings };
}

async function prepareDocument(
  input: SavePageInput,
  { user, existing, pageType }: SaveAccess
): Promise<PreparedDocument | { error: string }> {
  const storedTerms = existing ? await listPageTerms(existing.id) : [];
  const pageTerms = await resolvePageTerms(input.terms, pageType, storedTerms);
  if ("error" in pageTerms) return { error: pageTerms.error };

  const resolved = await resolvePageMeta(input, pageType, existing?.meta ?? {}, pageTerms.termIds);
  if ("error" in resolved) return { error: resolved.error };

  // The baseline is what the role's element rights compare the document with.
  let document: { content: RegionContent; styleSettings: StyleMap };
  let baseline: { content: RegionContent; styleSettings: StyleMap };
  if (existing) {
    const stored = await storedDocument(existing);
    const layout = await loadLayout(pageType);
    document = savedDocument(layout.content, stored, input);
    baseline = stored;
  } else {
    document = submittedDocument(input);
    baseline = await newPageStart(pageType);
  }

  const blocked = blockedElementsError(user.userRole ?? "", document, baseline);
  if (blocked) return { error: blocked };
  const badFilter = invalidFilterError(document.content);
  if (badFilter) return { error: badFilter };

  return {
    ...document,
    meta: resolved.meta,
    stylesheet: pageStylesheetFor(document.content, document.styleSettings, existing?.meta ?? {}),
    changedTerms: pageTerms.changed,
  };
}

async function writeTerms(pageId: number, changedTerms: Record<string, number[]>, executor: DbExecutor) {
  for (const [name, ids] of Object.entries(changedTerms)) {
    await replacePageTerms(pageId, name, ids, executor);
  }
}

async function createNewPage(
  input: SavePageInput,
  { user, pageType }: SaveAccess,
  slug: string,
  prepared: PreparedDocument
): Promise<PageDocumentData> {
  // Before the write, so a failed upload leaves no page behind.
  if (prepared.stylesheet) await uploadPageStylesheet(prepared.stylesheet);

  let routeSave = NO_MOVE;
  const page = await pageContentTransaction(async (tx) => {
    const created = await createPageDocument(
      {
        slug,
        content: prepared.content,
        title: input.title,
        status: input.status,
        pageType,
        authorId: user.userId,
        meta: withPageStylesheet(prepared.meta, prepared.stylesheet),
        styleSettings: prepared.styleSettings,
      },
      tx
    );
    await writeTerms(created.id, prepared.changedTerms, tx);
    routeSave = await savePageRoutes(created, input.createRedirectRoute ?? true, tx);
    await recordMenuInvalidation(tx, routeSave.menuNames);
    return created;
  });
  purgeMenus(routeSave.menuNames);
  await revalidateUrls(routeSave);
  if (page.status === "published") await purgeCdnPageLists([page.pageType]);
  return page;
}

// An unpublish clears a special type here; a type that blocks it was refused before.
async function updateStoredPage(
  input: SavePageInput,
  existing: PageDocumentData,
  slug: string,
  prepared: PreparedDocument
): Promise<PageDocumentData | undefined> {
  // Before the write, so a failed upload leaves the record as it was. A failed
  // write after it leaves a file that the next styled save overwrites.
  if (prepared.stylesheet) await uploadPageStylesheet(prepared.stylesheet);

  const unpublishes = leavesPublished(input, existing);
  const clearsType = unpublishes && registeredSpecialType(existing) !== undefined;
  let routeSave = NO_MOVE;
  const page = await pageContentTransaction(async (tx) => {
    const updated = await updatePageDocument(
      existing.id,
      {
        content: prepared.content,
        slug,
        title: input.title,
        status: input.status,
        meta: withPageStylesheet(prepared.meta, prepared.stylesheet),
        styleSettings: prepared.styleSettings,
      },
      tx
    );
    if (!updated) return undefined;

    await writeTerms(updated.id, prepared.changedTerms, tx);
    routeSave = await savePageRoutes(updated, input.createRedirectRoute ?? true, tx);
    if (unpublishes) routeSave = mergeMoves(routeSave, await unpublishPage(existing, tx));
    await recordMenuInvalidation(tx, routeSave.menuNames);
    return clearsType ? { ...updated, specialType: undefined } : updated;
  });
  purgeMenus(routeSave.menuNames);
  if (!page) return undefined;

  if (!prepared.stylesheet) await deletePageStylesheet(existing.meta);
  await revalidateUrls(routeSave);
  if (existing.status === "published" || page.status === "published") await purgeCdnPageLists([page.pageType]);
  return page;
}

function saveErrorResult(error: unknown, slug: string): SavePageResult {
  if (error instanceof PublishRuleError) return { ok: false, error: error.message };
  if (error instanceof PageOptionError) return { ok: false, error: error.message };
  if (error instanceof PageStylesheetError) return { ok: false, error: error.message };
  if (isUniqueViolation(error)) return { ok: false, error: `The slug "${slug}" is already taken.` };

  console.error("[nextpress] savePage failed", error);
  return { ok: false, error: "Could not save the page." };
}

// Saves the tree and the settings modal's metadata in one write. A missing `id`
// means create; the slug never decides, so a rename cannot fork the page.
export async function savePage(input: SavePageInput): Promise<SavePageResult> {
  const access = await saveAccess(input);
  if ("error" in access) return { ok: false, error: access.error };

  const refusal = statusRefusal(input, access);
  if (refusal) return { ok: false, error: refusal };

  // A slug is only unique within its type, so the access resolves the type first.
  const slug = await slugToSave(input, input.title, access.pageType, input.id, access.existing);
  if (isReservedSlug(slug, access)) return { ok: false, error: "That URL is reserved." };

  try {
    const prepared = await prepareDocument(input, access);
    if ("error" in prepared) return { ok: false, error: prepared.error };

    let page: PageDocumentData | undefined;
    if (access.existing) page = await updateStoredPage(input, access.existing, slug, prepared);
    else page = await createNewPage(input, access, slug, prepared);
    if (!page) return { ok: false, error: "That page no longer exists." };

    return await saveSpecialType(input, page);
  } catch (error) {
    return saveErrorResult(error, slug);
  }
}

// The stored document plus its tree composed against the layout of its type.
export interface LoadedPage extends SavedPageDocument {
  tree: CanvasNode[];
  styleSettings: StyleMap;
  hasLayout: boolean;
  // Whether the layout has a region that can accept content.
  hasRegion: boolean;
  // The page type of the layout that renders the page. Absent when no layout renders.
  templateName?: string;
  // What the author calls that layout. Absent when no layout renders.
  layoutLabel?: string;
  // Whether the stored content has at least one node.
  hasStoredContent: boolean;
  dormantContent: DormantContent;
  // The page's terms of the taxonomies that list its type.
  terms: Record<string, TermOption[]>;
}

export async function loadPage(id: number): Promise<LoadedPage | undefined> {
  const page = await readPage(id);
  if (!page) return undefined;

  if (!(await canCurrentUserEditPage(page))) return undefined;

  const composed = await composePage({
    pageType: page.pageType,
    content: page.content,
    elements: [],
  });
  const label = layoutLabel(composed.templateName);

  return {
    ...savedPageDocument(page),
    tree: composed.tree,
    styleSettings: (await findPageStyleSettings(page.id)) ?? {},
    hasLayout: composed.hasLayout,
    hasRegion: composed.hasRegion,
    hasStoredContent: nodesOf(page.content).length > 0,
    ...(composed.templateName !== undefined && { templateName: composed.templateName }),
    ...(label !== undefined && { layoutLabel: label }),
    dormantContent: composed.dormantContent,
    terms: await listPageTermOptions(page.id, nextpressRegistries.taxonomies.forPageType(page.pageType)),
  };
}

export type PurgePageCdnResult = { queuedWithinSeconds: number } | { error: string };

// Purges the saved urls of the page and the pages under them, as a page save does. An unsaved url change is not purged.
export async function purgePageCdn(id: number): Promise<PurgePageCdnResult> {
  const page = await readPage(id);
  if (!page) return { error: "That page no longer exists." };
  if (!(await canCurrentUserEditPage(page))) return { error: "You cannot edit that page." };

  if (!isCdnPurgeOn()) return { error: "CDN is not enabled for this site." };

  await purgeCdnUrlTrees(await pageRouteUrls(page.pageType, id));
  return { queuedWithinSeconds: purgeWaitSeconds() };
}

// For Reset and the fill on OK. It does not check if the special type is free: Save does.
export async function loadPageDefaults(pageType: string, specialType?: string): Promise<PageDefaults> {
  if (!(await canCurrentUserUseBuilder())) throw new Error("[nextpress] not authorised");

  const special = specialType === undefined ? undefined : specialPageDefault(specialType);
  return {
    pageStart: await newPageStart(pageType),
    ...(special && { specialDefault: { content: special.content, styleSettings: special.styleSettings } }),
  };
}

export async function checkSlugAvailability(
  desired: string,
  pageType: string,
  currentId?: number
): Promise<SlugAvailability> {
  if (!(await canCurrentUserCreatePageOfType(pageType)))
    return { resolved: desired, available: false };

  return checkSlug(desired, pageType, currentId);
}
