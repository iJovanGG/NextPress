import {
  deleteSiteOption,
  deleteSiteOptions,
  getSiteOption,
  updateSiteOption,
  updateSiteOptions,
} from "NextPress/site-options/siteOptionsCache";
import { formatSiteDate, formatSiteDateTime, formatSiteTime } from "NextPress/site-options/siteDateFormat";
import { getMenu } from "NextPress/menus/getMenu";
import { nextpressMail } from "NextPress/mail/nextpressMail";
import { nextpressIcon } from "NextPress/icons/nextpressIcon";
import { getSpecialPage, getSpecialPageRoute } from "NextPress/special-pages/lookupSpecialPage";
import {
  getPageById,
  getPagesByPageType,
  getPagesForTaxonomy,
  getPagesForTerm,
  searchPagesByTitle,
} from "NextPress/db/queries/pageLookup";
import { getChildTerms, getTaxonomyTerms, getTerm } from "NextPress/db/queries/termLookup";
import { getTaxonomyOptions } from "NextPress/taxonomies/taxonomyOptionValues";
import { listPageTypes, listTaxonomies } from "NextPress/methods/registeredLists";
import { createPageDocument } from "NextPress/page-builder/canvas/storage";
import { uniqueSlug } from "NextPress/db/queries/pages";
import { createTerm } from "NextPress/db/queries/terms";
import { addPageTerms } from "NextPress/db/queries/pageTerms";
import { saveTemplateContent } from "NextPress/db/queries/templates";
import { currentUser } from "NextPress/authentication/currentUser";
import { currentUserCan } from "NextPress/authorization/capabilities";
import {
  deleteObject,
  deletePrivateObject,
  putObject,
  putObjectBody,
  putPrivateObject,
  readObject,
  readPrivateObject,
} from "NextPress/media/storage";
import { callServerActionOnServer } from "NextPress/server-actions/callServerActionOnServer";
import { loadForm } from "NextPress/forms/server/formCache";
import { findFormByName } from "NextPress/db/queries/forms";
import { submitForm } from "NextPress/forms/actions";
import { validateStoredFields } from "NextPress/forms/server/validateStoredFields";
import { verifyBotDetection } from "NextPress/forms/server/botDetection";
import { checkNpFormSubmission } from "NextPress/forms/server/checkNpFormSubmission";
import { commitUploadedFiles, createFileUpload, lockFileUploadsForUpdate } from "NextPress/db/queries/fileUploads";
import { presignNextpressFormFields } from "NextPress/uploads/presignFormFields";
import { presignPrivateDownload } from "NextPress/uploads/privateDownload";
import { presignFile } from "NextPress/uploads/presignFile";
import { waitForUploadConfirmation } from "NextPress/uploads/uploadConfirmationCache";
import { commitFormFiles } from "NextPress/uploads/commitFormFiles";
import { commitFiles } from "NextPress/uploads/commitFiles";
import { presignUploadTicket } from "NextPress/media/uploadTicket";
import { clearRateLimit, hitRateLimit } from "NextPress/rate-limit/hitRateLimit";
import { hashedClientIp } from "NextPress/rate-limit/hashedClientIp";
import { addCdnTag, cdnPurgeAllPages, purgeCdnTag, requestCdnPurgeEverything, requestCdnTagPurge } from "NextPress/cdn/cdnTags";

// The host methods an addon calls through nextpress/exports. The barrel reads
// them from globalThis, so dist/exports bundles no second copy of them.
const methods = {
  getSiteOption,
  updateSiteOption,
  updateSiteOptions,
  deleteSiteOption,
  deleteSiteOptions,
  formatSiteDate,
  formatSiteTime,
  formatSiteDateTime,
  getMenu,
  nextpressMail,
  nextpressIcon,
  getSpecialPage,
  getSpecialPageRoute,
  getPageById,
  getPagesByPageType,
  searchPagesByTitle,
  getPagesForTerm,
  getPagesForTaxonomy,
  getTerm,
  getChildTerms,
  getTaxonomyTerms,
  getTaxonomyOptions,
  currentUser,
  currentUserCan,
  putObject,
  putObjectBody,
  readObject,
  deleteObject,
  putPrivateObject,
  readPrivateObject,
  deletePrivateObject,
  listPageTypes,
  listTaxonomies,
  createPageDocument,
  uniqueSlug,
  createTerm,
  addPageTerms,
  saveTemplateContent,
  callServerActionOnServer,
  getFormById: loadForm,
  // Not cached: the cache uses ids as keys, so a rename would leave an old name behind.
  getFormByName: findFormByName,
  submitForm,
  verifyBotDetection,
  checkNpFormSubmission,
  validateFields: validateStoredFields,
  createFileUpload,
  commitUploadedFiles,
  lockFileUploadsForUpdate,
  presignNextpressFormFields,
  presignPrivateDownload,
  presignFile,
  presignUploadTicket,
  waitForUploadConfirmation,
  commitFormFiles,
  commitFiles,
  hitRateLimit,
  clearRateLimit,
  hashedClientIp,
  addCdnTag,
  purgeCdnTag,
  requestCdnTagPurge,
  requestCdnPurgeEverything,
  cdnPurgeAllPages,
};

export type NextpressMethods = typeof methods;

// On globalThis because Next evaluates a module once per graph (instrumentation,
// RSC, SSR, route handlers) with no shared module cache.
declare global {
  var __NEXTPRESS_METHODS__: NextpressMethods | undefined;
}

export function registerNextpressMethods(): void {
  globalThis.__NEXTPRESS_METHODS__ = methods;
}
