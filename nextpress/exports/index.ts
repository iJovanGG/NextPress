// The public API a plugin may import from `nextpress/exports`.
//
// Named exports only -- this barrel IS the allowlist, and an `export *` would
// publish every table added later. The migration runner is deliberately absent:
// plugins ship migration files, the host decides when to run them.

export { db } from "NextPress/db/client";
import { user as userTable } from "NextPress/db/schema/auth";
import type { SentMessageInfo } from "nodemailer";
import type { SiteOptionPair } from "NextPress/db/queries/siteOptions";
import type { SiteOptionKeyInput } from "NextPress/site-options/siteOptionKeys";
import type { NextpressMenuItem } from "NextPress/menus/buildMenuTree";
import type { IconControlSetting } from "NextPress/icons/nextpressIcon";
import type { NextpressMailInput } from "NextPress/mail/nextpressMail";
import type { PageEntry } from "NextPress/db/queries/pages";
import type {
  KeysetPagination,
  KeysetResult,
  OffsetPagination,
  OffsetResult,
  PageCursor,
  DateCursor,
  TermOrderCursor,
  NpPage,
  PageEntryWithTerms,
} from "NextPress/db/queries/pageLookup";
import type {
  NpTerm,
  TermKeysetPagination,
  TermKeysetResult,
  TermOffsetPagination,
  TermOffsetResult,
  TermTreeCursor,
} from "NextPress/db/queries/termLookup";
import type { RegisteredItem } from "NextPress/methods/registeredLists";
import type { Readable } from "node:stream";
import type { DbExecutor } from "NextPress/db/client";
import type { PageDocumentData } from "NextPress/page-builder/canvas/storage";
import type { PageStatus } from "NextPress/db/schema/pages";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { RegionContent } from "NextPress/documents/regions";
import type { TemplateType } from "NextPress/registries/types/templates";
import type { TemplateOptions } from "NextPress/db/queries/templates";
import type { TermInput, TermWriteResult, TaxonomyShape } from "NextPress/db/queries/terms";
import type { StoredForm } from "NextPress/db/queries/forms";
import type { FileUpload, FileUploadInput, UploadCommit } from "NextPress/db/queries/fileUploads";
import type { PrepareResult, SubmissionPayload, SubmitResult } from "NextPress/forms/shared/sendSubmission";
import type { CheckedSubmission } from "NextPress/forms/shared/formChecks";
import type { FormField, StoredFormField, UploadForm } from "NextPress/forms/shared/formTypes";
import type { UploadTicket } from "NextPress/media/uploadTicket";
import type { FileUploadVisibility } from "NextPress/db/schema/fileUploads";
import type { FormFilesCommit } from "NextPress/uploads/commitFormFiles";
import type { PresignFileInput } from "NextPress/uploads/presignFile";
import type { CommitFilesInput, CommitFilesResult } from "NextPress/uploads/commitFiles";
import type { ConfirmationOutcome } from "NextPress/uploads/uploadConfirmationCache";
import type { CheckNpFormOptions, NpFormCheck } from "NextPress/forms/server/checkNpFormSubmission";
import type { RateLimitResult } from "NextPress/rate-limit/SlidingWindowRateLimiter";
import { nextpressMethod } from "./nextpressMethod";

export { ServerException } from "NextPress/server-actions/ServerException";

// The SSR flavour of a compiled server action stub calls this, and it throws.
export { callServerActionDuringRender as callServerAction } from "NextPress/server-actions/callServerAction";

// The stub in a serverOnly build calls this: the action runs in the host's process.
export function callServerActionOnServer(id: string, args: unknown[]): Promise<unknown> {
  return nextpressMethod("callServerActionOnServer")(id, args);
}

export { pages, pageStatusEnum, pageStatuses } from "NextPress/db/schema/pages";
export type { Page, NewPage, PageStatus } from "NextPress/db/schema/pages";

export { templates } from "NextPress/db/schema/templates";
export type { Template, NewTemplate } from "NextPress/db/schema/templates";

export { media, mediaStatusEnum, mediaStatuses } from "NextPress/db/schema/media";
export type {
  Media,
  NewMedia,
  MediaStatus,
  MediaVariant,
  MediaVariants,
} from "NextPress/db/schema/media";

export {
  addons,
  addonStatusEnum,
  addonStatuses,
  addonTypeEnum,
  addonTypes,
} from "NextPress/db/schema/addons";
export type { Addon, NewAddon, AddonStatus, AddonType } from "NextPress/db/schema/addons";

export { terms } from "NextPress/db/schema/terms";
export type { TermRow as Term } from "NextPress/db/schema/terms";

export { pageTerms } from "NextPress/db/schema/pageTerms";
export type { PageTermRow as PageTerm } from "NextPress/db/schema/pageTerms";

export { siteOptions } from "NextPress/db/schema/siteOptions";
export type { SiteOption, NewSiteOption } from "NextPress/db/schema/siteOptions";

// Host methods, read from the store at call time so the host's own instance
// runs. See nextpress/methods/nextpressMethods.ts.
export type {
  SiteOptionKeyInput,
  SiteOptionPair,
  NextpressMenuItem,
  NextpressMailInput,
  PageEntry,
  KeysetPagination,
  KeysetResult,
  OffsetPagination,
  OffsetResult,
  PageCursor,
  DateCursor,
  TermOrderCursor,
  NpPage,
  PageEntryWithTerms,
  RegisteredItem,
  DbExecutor,
  PageDocumentData,
  PageMeta,
  StyleMap,
  RegionContent,
  TemplateType,
  TemplateOptions,
  TermInput,
  TermWriteResult,
  TaxonomyShape,
  NpTerm,
  TermKeysetPagination,
  TermKeysetResult,
  TermOffsetPagination,
  TermOffsetResult,
  TermTreeCursor,
};

export function getSiteOption<T>(key: SiteOptionKeyInput, fallback: T): Promise<T> {
  return nextpressMethod("getSiteOption")(key, fallback);
}

export function updateSiteOption(key: SiteOptionKeyInput, value: unknown): Promise<void> {
  return nextpressMethod("updateSiteOption")(key, value);
}

export function updateSiteOptions(pairs: SiteOptionPair[]): Promise<void> {
  return nextpressMethod("updateSiteOptions")(pairs);
}

// Records that the page being rendered shows `name:value`, so a later
// `purgeCdnTag(name, value)` removes the page from the CDN cache. Does nothing
// outside a public page render.
export function addCdnTag(name: string, value: string): void {
  nextpressMethod("addCdnTag")(name, value);
}

// Removes the cached copies of every page that has the tag. Returns the purged paths.
export function purgeCdnTag(name: string, value: string): Promise<string[]> {
  return nextpressMethod("purgeCdnTag")(name, value);
}

// Queues a purge of one Cloudflare tag, `name:value` with the value URL-encoded. Does nothing while the CDN purge is off.
export function requestCdnTagPurge(tag: string): Promise<void> {
  return nextpressMethod("requestCdnTagPurge")(tag);
}

// Queues a purge of the whole Cloudflare cache, including files and images. Prefer `cdnPurgeAllPages`, which keeps those cached.
export function requestCdnPurgeEverything(): Promise<void> {
  return nextpressMethod("requestCdnPurgeEverything")();
}

// For a change that no tag describes. Removes every cached page.
export function cdnPurgeAllPages(): Promise<void> {
  return nextpressMethod("cdnPurgeAllPages")();
}

export function deleteSiteOption(key: SiteOptionKeyInput): Promise<void> {
  return nextpressMethod("deleteSiteOption")(key);
}

export function deleteSiteOptions(keys: SiteOptionKeyInput[]): Promise<void> {
  return nextpressMethod("deleteSiteOptions")(keys);
}

export function getMenu(menuName: string): Promise<NextpressMenuItem[]> {
  return nextpressMethod("getMenu")(menuName);
}

export type { IconControlSetting } from "NextPress/icons/nextpressIcon";

// The SVG code of an icon control value, or "" when there is no icon. Server only.
export function nextpressIcon(setting: IconControlSetting | undefined): string {
  return nextpressMethod("nextpressIcon")(setting);
}

export type { StoredForm as NpForm } from "NextPress/db/queries/forms";
export type { FormField, FormControl, StoredFormField, StoredFormControl, UploadForm } from "NextPress/forms/shared/formTypes";
export type { ChoiceControlHandle, ControlHandle, FormHandle } from "NextPress/forms/shared/formHandles";
export type { FormOptions, FormType } from "NextPress/forms/shared/formOptions";

export function getFormById(id: number): Promise<StoredForm | undefined> {
  return nextpressMethod("getFormById")(id);
}

// The name is the key an admin sets in the form builder.
export function getFormByName(name: string): Promise<StoredForm | undefined> {
  return nextpressMethod("getFormByName")(name);
}

// For server code. An addon's client form cannot pass this as an action: it posts to its own route with `target`.
export function submitForm(payload: SubmissionPayload): Promise<SubmitResult> {
  return nextpressMethod("submitForm")(payload);
}

// For the action or route of a code form: pass the payload as it came. It passes without both Turnstile keys;
// with them, a payload without a valid token fails, unless `failOpen` is set and Cloudflare is down.
export function verifyBotDetection(payload: unknown, options?: { failOpen?: boolean }): Promise<SubmitResult> {
  return nextpressMethod("verifyBotDetection")(payload, options);
}

// For the action or route of a code form: pass the whole payload. Order: honeypot, rate limits, bot check, fields.
// With `botCheck` and both Turnstile keys, a payload without a valid token fails, unless `failOpen` is set and Cloudflare is down.
export function checkNpFormSubmission(
  form: { fields: readonly FormField[] },
  payload: unknown,
  options?: CheckNpFormOptions
): Promise<NpFormCheck> {
  return nextpressMethod("checkNpFormSubmission")(form, payload, options);
}
export type { NpFormCheck, CheckNpFormOptions, RateLimitRule, BotCheckOptions } from "NextPress/forms/server/checkNpFormSubmission";

// In-memory sliding window: allowed while fewer than `limit` hits of `key` fall in `windowSeconds`.
// Pick your own key, for example `myForm:${await hashedClientIp()}`. A restart resets the counts.
// It runs the host copy, so a change of the store in the host reaches every addon.
export function hitRateLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  return nextpressMethod("hitRateLimit")(key, limit, windowSeconds);
}

// Drops the hits of `key`, for example after a good login. It runs the host copy, as hitRateLimit.
export function clearRateLimit(key: string): void {
  return nextpressMethod("clearRateLimit")(key);
}

// A hash of the client IP for a rate limit key. `CLIENT_IP_HEADER` says which header holds the IP.
export function hashedClientIp(): Promise<string> {
  return nextpressMethod("hashedClientIp")();
}

// The form result for a blocked hit: "Too many submissions. Try again in N minutes."
export { tooManySubmissions } from "NextPress/rate-limit/tooManySubmissions";
export type { RateLimitResult } from "NextPress/rate-limit/SlidingWindowRateLimiter";

// Pure: checks the posted values with the same rules as the browser.
// Pass `{ timeZone }` from the payload, and a datetime value becomes the UTC instant of that local time.
export function validateFields(
  form: { fields: readonly StoredFormField[] },
  data: unknown,
  zone?: { timeZone: unknown }
): CheckedSubmission {
  return nextpressMethod("validateFields")(form, data, zone);
}
export type { CheckedSubmission, FieldErrors } from "NextPress/forms/shared/formChecks";
export type {
  PrepareAction,
  PrepareResult,
  SubmissionPayload,
  SubmitAction,
  SubmitResult,
} from "NextPress/forms/shared/sendSubmission";

// For a prepare route: checks the fields, and returns one upload ticket for each file when all pass.
export function presignNextpressFormFields(form: UploadForm, values: unknown): Promise<PrepareResult> {
  return nextpressMethod("presignNextpressFormFields")(form, values);
}
export type { UploadTicket } from "NextPress/media/uploadTicket";

// Writes the upload record of one file, and returns its upload ticket. The visibility picks the bucket.
export function presignFile(input: PresignFileInput): Promise<UploadTicket> {
  return nextpressMethod("presignFile")(input);
}

// The upload ticket for an upload that you made with createFileUpload, with the visibility that you gave it.
export function presignUploadTicket(
  key: string,
  contentType: string,
  contentLength: number,
  uploadId: string,
  sizes: string,
  visibility: FileUploadVisibility
): Promise<UploadTicket> {
  return nextpressMethod("presignUploadTicket")(key, contentType, contentLength, uploadId, sizes, visibility);
}

// Locks, checks and commits the uploads of every file field. When the result is not ok, roll `tx` back.
export function commitFormFiles(form: UploadForm, values: Record<string, unknown>, tx: DbExecutor): Promise<FormFilesCommit> {
  return nextpressMethod("commitFormFiles")(form, values, tx);
}
export type { FormFilesCommit } from "NextPress/uploads/commitFormFiles";

// Locks, checks and commits the uploads of one scope, with the rules as parameters. On a failure, roll `tx` back.
export function commitFiles(input: CommitFilesInput, tx: DbExecutor): Promise<CommitFilesResult> {
  return nextpressMethod("commitFiles")(input, tx);
}
export type { CommitFilesInput, CommitFilesResult } from "NextPress/uploads/commitFiles";

// Waits for the verifier to check the upload. The result is ready, failed, or pending when the presigned URL expired first.
// A verdict from before this call is only in the database, so read the upload first.
export function waitForUploadConfirmation(uploadId: string): Promise<ConfirmationOutcome> {
  return nextpressMethod("waitForUploadConfirmation")(uploadId);
}
export type { ConfirmationOutcome } from "NextPress/uploads/uploadConfirmationCache";
export type { PresignFileInput } from "NextPress/uploads/presignFile";

// A temporary URL for a committed private upload of the given type, or undefined when the upload does not fit.
// It does not check the user: the route that calls it does. The TTL is 1 to 604800 seconds, else it throws.
export function presignPrivateDownload(uploadId: string, uploadType: string, ttlSeconds: number): Promise<string | undefined> {
  return nextpressMethod("presignPrivateDownload")(uploadId, uploadType, ttlSeconds);
}

// An upload with no media record. It must be committed before `validUntil`, or the sweep deletes it.
export function createFileUpload(input: FileUploadInput): Promise<string> {
  return nextpressMethod("createFileUpload")(input);
}

// Commits only `ready` uploads of the scope. Roll back the transaction when `failedIds` is not empty.
export function commitUploadedFiles(uploadIds: string[], scope: string, executor?: DbExecutor): Promise<UploadCommit> {
  return nextpressMethod("commitUploadedFiles")(uploadIds, scope, executor);
}
// Locks the uploads until `tx` ends. Call it before validateFileUploads and the commit, in one transaction.
export function lockFileUploadsForUpdate(uploadIds: string[], tx: DbExecutor): Promise<FileUpload[]> {
  return nextpressMethod("lockFileUploadsForUpdate")(uploadIds, tx);
}
export { validateFileUploads } from "NextPress/uploads/validateFileUploads";
export type { CommittedFile, FileUpload, FileUploadInput, UploadCommit } from "NextPress/db/queries/fileUploads";
export type { UploadFileData } from "NextPress/db/schema/fileUploads";

export function nextpressMail(
  input: NextpressMailInput,
  timeoutMs?: number
): Promise<SentMessageInfo> {
  return nextpressMethod("nextpressMail")(input, timeoutMs);
}

export function getSpecialPage(name: string): Promise<PageEntry | null> {
  return nextpressMethod("getSpecialPage")(name);
}

export function getSpecialPageRoute(name: string): Promise<string | null> {
  return nextpressMethod("getSpecialPageRoute")(name);
}

// `includeTaxonomyTerms` adds a `terms` prop, keyed by taxonomy name. The list methods
// take it inside `conf`.
export function getPageById(
  id: number,
  includeTaxonomyTerms?: string | string[]
): Promise<PageEntryWithTerms | null> {
  return nextpressMethod("getPageById")(id, includeTaxonomyTerms);
}

// The list methods take two pagination forms. `{ page, perPage }` returns a
// total; `{ perPage, after }` returns `hasMore`, and `after` is the
// `{ publishedAt, id }` of the last entry of the previous result.
export function getPagesByPageType(pageTypes: string | string[], conf: KeysetPagination): Promise<KeysetResult>;
export function getPagesByPageType(pageTypes: string | string[], conf?: OffsetPagination): Promise<OffsetResult>;
export function getPagesByPageType(
  pageTypes: string | string[],
  conf?: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult> {
  return nextpressMethod("getPagesByPageType")(pageTypes, conf as OffsetPagination);
}

// The text needs at least 3 characters after trimming, or the method throws.
export function searchPagesByTitle(
  title: string,
  pageTypes: string | string[] | undefined,
  conf: KeysetPagination
): Promise<KeysetResult>;
export function searchPagesByTitle(
  title: string,
  pageTypes?: string | string[],
  conf?: OffsetPagination
): Promise<OffsetResult>;
export function searchPagesByTitle(
  title: string,
  pageTypes?: string | string[],
  conf?: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult> {
  return nextpressMethod("searchPagesByTitle")(title, pageTypes, conf as OffsetPagination);
}

// One term lists newest first, or in the term's own order when `sortByPageTermOrder` is true.
// With `includeDescendants`, the pages of every term below are listed too, always newest first.
export function getPagesForTerm(
  termId: number,
  includeDescendants: boolean | undefined,
  conf: KeysetPagination,
  sortByPageTermOrder?: boolean
): Promise<KeysetResult>;
export function getPagesForTerm(
  termId: number,
  includeDescendants?: boolean,
  conf?: OffsetPagination,
  sortByPageTermOrder?: boolean
): Promise<OffsetResult>;
export function getPagesForTerm(
  termId: number,
  includeDescendants?: boolean,
  conf?: OffsetPagination | KeysetPagination,
  sortByPageTermOrder?: boolean
): Promise<OffsetResult | KeysetResult> {
  return nextpressMethod("getPagesForTerm")(termId, includeDescendants, conf as OffsetPagination, sortByPageTermOrder);
}

export function getPagesForTaxonomy(name: string, conf: KeysetPagination): Promise<KeysetResult>;
export function getPagesForTaxonomy(name: string, conf?: OffsetPagination): Promise<OffsetResult>;
export function getPagesForTaxonomy(
  name: string,
  conf?: OffsetPagination | KeysetPagination
): Promise<OffsetResult | KeysetResult> {
  return nextpressMethod("getPagesForTaxonomy")(name, conf as OffsetPagination);
}

export function getTerm(termId: number): Promise<NpTerm | null> {
  return nextpressMethod("getTerm")(termId);
}

// The direct children of a term, in tree order. Same two pagination forms as the page lists.
export function getChildTerms(termId: number, conf: TermKeysetPagination): Promise<TermKeysetResult>;
export function getChildTerms(termId: number, conf?: TermOffsetPagination): Promise<TermOffsetResult>;
export function getChildTerms(
  termId: number,
  conf?: TermOffsetPagination | TermKeysetPagination
): Promise<TermOffsetResult | TermKeysetResult> {
  return nextpressMethod("getChildTerms")(termId, conf as TermOffsetPagination);
}

// All terms of a taxonomy in a flat list, in tree order.
export function getTaxonomyTerms(name: string, conf: TermKeysetPagination): Promise<TermKeysetResult>;
export function getTaxonomyTerms(name: string, conf?: TermOffsetPagination): Promise<TermOffsetResult>;
export function getTaxonomyTerms(
  name: string,
  conf?: TermOffsetPagination | TermKeysetPagination
): Promise<TermOffsetResult | TermKeysetResult> {
  return nextpressMethod("getTaxonomyTerms")(name, conf as TermOffsetPagination);
}

// The values of a taxonomy's own settings: its declared taxonomyOptions over their defaults.
export function getTaxonomyOptions(taxonomyName: string): Promise<Record<string, unknown>> {
  return nextpressMethod("getTaxonomyOptions")(taxonomyName);
}

// The signed-in user of the current request, or undefined when signed out.
export function currentUser(): Promise<{ userId: string; userRole: string } | undefined> {
  return nextpressMethod("currentUser")();
}

// Whether the signed-in user holds the capability. False when signed out.
export function currentUserCan(capability: string): Promise<boolean> {
  return nextpressMethod("currentUserCan")(capability);
}

// The page types and taxonomies that addons registered, with the addon that owns each.
export function listPageTypes(): RegisteredItem[] {
  return nextpressMethod("listPageTypes")();
}

export function listTaxonomies(): RegisteredItem[] {
  return nextpressMethod("listTaxonomies")();
}

// The write methods take an optional `executor`: pass the `tx` of a `db.transaction()` the
// addon opened, and every write joins it. A rollback then removes all of them.
export function createPageDocument(
  input: {
    slug: string;
    content: RegionContent;
    title: string;
    authorId: string;
    pageType: string;
    status?: PageStatus;
    meta?: PageMeta;
    styleSettings?: StyleMap;
  },
  executor?: DbExecutor
): Promise<PageDocumentData> {
  return nextpressMethod("createPageDocument")(input, executor);
}

// `desired` if free within the page type, else the lowest free suffix (-2, -3, ...).
export function uniqueSlug(
  desired: string,
  pageType: string,
  excludeId?: number,
  executor?: DbExecutor
): Promise<string> {
  return nextpressMethod("uniqueSlug")(desired, pageType, excludeId, executor);
}

// Returns `{ error }` for a bad input, as the terms screen does.
export function createTerm(
  taxonomy: TaxonomyShape,
  input: TermInput,
  executor?: DbExecutor
): Promise<TermWriteResult> {
  return nextpressMethod("createTerm")(taxonomy, input, executor);
}

export function addPageTerms(pageId: number, termIds: number[], executor?: DbExecutor): Promise<void> {
  return nextpressMethod("addPageTerms")(pageId, termIds, executor);
}

// Stores a template, replacing the one of the same target and type.
export function saveTemplateContent(
  target: string,
  type: TemplateType,
  source: string,
  content: RegionContent,
  styleSettings?: StyleMap,
  templateOptions?: TemplateOptions,
  executor?: DbExecutor
): Promise<void> {
  return nextpressMethod("saveTemplateContent")(target, type, source, content, styleSettings, templateOptions, executor);
}

// The public bucket (media, page stylesheets) and the private bucket (zips).
// Keys only: the URL of a public object is derived from its key. Host methods, so the
// S3 client stays in the host and is not bundled into dist/exports.
export function putObject(key: string, body: string, contentType: string, cacheControl: string): Promise<void> {
  return nextpressMethod("putObject")(key, body, contentType, cacheControl);
}

// The length is required: S3 refuses a stream of unknown length.
export function putObjectBody(
  key: string,
  body: Readable | Buffer,
  contentType: string,
  contentLength: number,
  cacheControl: string
): Promise<void> {
  return nextpressMethod("putObjectBody")(key, body, contentType, contentLength, cacheControl);
}

export function readObject(key: string): Promise<Readable> {
  return nextpressMethod("readObject")(key);
}

export function deleteObject(key: string): Promise<void> {
  return nextpressMethod("deleteObject")(key);
}

// A file from disk, streamed.
export function putPrivateObject(key: string, filePath: string): Promise<void> {
  return nextpressMethod("putPrivateObject")(key, filePath);
}

export function readPrivateObject(key: string): Promise<Readable> {
  return nextpressMethod("readPrivateObject")(key);
}

export function deletePrivateObject(key: string): Promise<void> {
  return nextpressMethod("deletePrivateObject")(key);
}

// The public URL of an object key.
export { publicUrl } from "NextPress/media/config";

// The meta keys of a page: its stylesheet path (`page/<uuid>.css?v=<hash>`) and the term id its URL hangs under.
export { PAGE_STYLESHEET_OPTION } from "NextPress/registries/types/pageTypes";
export { URL_PARENT_OPTION } from "NextPress/page-types/commonPageOptions";

// `account`, `session` and `verification` are deliberately absent: they hold
// password hashes, OAuth tokens and live session tokens. The types are derived
// here rather than in the schema, which better-auth's CLI generates.
export { user } from "NextPress/db/schema/auth";
export type User = typeof userTable.$inferSelect;
export type NewUser = typeof userTable.$inferInsert;

// Per-request state, opened by the host at the page route, a server action and the
// builder's loader. `runWithRequest` stays unexported: an addon opening its own
// scope could forge the user on it.
export { getRequestContext } from "NextPress/request-store/requestStore";
export type {
  RequestContext,
  PageRequestContext,
  TaxonomyRequestContext,
  RequestUser,
  RequestPage,
} from "NextPress/request-store/requestStore";

// A topbarItems declaration, what its process returns, and the process itself.
export type {
  TopbarItem,
  TopbarItemDeclaration,
  TopbarProcess,
} from "NextPress/cpanel-bar/topbarItemRegistry";

// A specialPages declaration.
export type { SpecialPageDecl } from "NextPress/special-pages/specialPageRegistry";

// Re-exported so a plugin uses the host's drizzle-orm, not a second copy.
export {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  not,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

// Display formatting. Each pins the host's locale and UTC, so an addon's dates
// match the rest of the site and survive hydration -- a formatter left to the
// runtime's defaults differs between the server render and the browser.
export {
  formatDate,
  formatDateMedium,
  formatMonthYear,
  formatDateTime,
  formatDateTimeLong,
  formatBytes,
} from "NextPress/helpers/format";

// For a component. The date and the time in the date format and the time zone of
// the site, and in the time zone of the browser. The root layout gives the settings.
export { useSiteDateFormat } from "NextPress/site-options/SiteSettingsProvider";
export type { SiteDateFormatters } from "NextPress/site-options/SiteSettingsProvider";

// For server code. The date and the time in the date format and the time zone of the site.
export function formatSiteDate(value: Date | string | number): Promise<string> {
  return nextpressMethod("formatSiteDate")(value);
}

export function formatSiteTime(value: Date | string | number): Promise<string> {
  return nextpressMethod("formatSiteTime")(value);
}

export function formatSiteDateTime(value: Date | string | number): Promise<string> {
  return nextpressMethod("formatSiteDateTime")(value);
}

// Sets the site's color mode: "dark", "light", or "device" (the system setting).
// Browser only. It saves a cookie and sets the class on the body.
export { setModeBodyClass } from "NextPress/exports/setModeBodyClass";
export type { ColorMode } from "NextPress/exports/setModeBodyClass";

// The host's TypographyValue -> CSS mapping, for an element that styles one of
// its own parts from its own typography setting.
export { typographyToCss } from "NextPress/components/input-controls/typography";

// A file picker value and the URLs of its sizes. See nextpress/media/pickedMedia.ts.
export { NextpressMedia } from "NextPress/media/NextpressMedia";
export type {
  PickedMedia,
  PickedMediaSize,
  PublicPickedMedia,
} from "NextPress/media/pickedMedia";

// The prop every element gets: "builder" in the canvas, "live" on a page.
export type { DocumentContext } from "NextPress/page-builder/registry/types";

// The client boundary for a server element rendering a client child by file.
// See nextpress/addon-runtime/slot/ClientSlot.tsx.
export { default as ClientSlot } from "NextPress/addon-runtime/slot/clientSlotRef";
export type { ClientSlotStubProps as ClientSlotProps } from "NextPress/addon-runtime/slot/clientSlotRef";
