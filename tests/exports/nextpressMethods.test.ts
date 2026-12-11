import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: vi.fn(),
  updateSiteOption: vi.fn(),
  updateSiteOptions: vi.fn(),
  deleteSiteOption: vi.fn(),
  deleteSiteOptions: vi.fn(),
}));
vi.mock("NextPress/db/queries/pageLookup", () => ({
  getPageById: vi.fn(),
  getPagesByPageType: vi.fn(),
  searchPagesByTitle: vi.fn(),
  getPagesForTerm: vi.fn(),
  getPagesForTaxonomy: vi.fn(),
}));
vi.mock("NextPress/db/queries/termLookup", () => ({
  getTerm: vi.fn(),
  getChildTerms: vi.fn(),
  getTaxonomyTerms: vi.fn(),
}));
vi.mock("NextPress/methods/registeredLists", () => ({ listPageTypes: vi.fn(), listTaxonomies: vi.fn() }));
vi.mock("NextPress/page-builder/canvas/storage", () => ({ createPageDocument: vi.fn() }));
vi.mock("NextPress/db/queries/pages", () => ({ uniqueSlug: vi.fn() }));
vi.mock("NextPress/db/queries/terms", () => ({ createTerm: vi.fn() }));
vi.mock("NextPress/db/queries/pageTerms", () => ({ addPageTerms: vi.fn() }));
vi.mock("NextPress/db/queries/templates", () => ({ saveTemplateContent: vi.fn() }));
vi.mock("NextPress/authorization/capabilities", () => ({ currentUserCan: vi.fn() }));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: vi.fn() }));
vi.mock("NextPress/media/storage", () => ({
  putObject: vi.fn(),
  putObjectBody: vi.fn(),
  readObject: vi.fn(),
  deleteObject: vi.fn(),
  putPrivateObject: vi.fn(),
  readPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
}));
vi.mock("NextPress/menus/getMenu", () => ({ getMenu: vi.fn() }));
vi.mock("NextPress/mail/nextpressMail", () => ({ nextpressMail: vi.fn() }));
vi.mock("NextPress/special-pages/lookupSpecialPage", () => ({
  getSpecialPage: vi.fn(),
  getSpecialPageRoute: vi.fn(),
}));

import { registerNextpressMethods } from "NextPress/methods/nextpressMethods";
import { getMenu as hostGetMenu } from "NextPress/menus/getMenu";
import { getSiteOption as hostGetSiteOption } from "NextPress/site-options/siteOptionsCache";
import { getMenu, getSiteOption, nextpressMail } from "NextPress/exports";

afterEach(() => {
  globalThis.__NEXTPRESS_METHODS__ = undefined;
  vi.clearAllMocks();
});

describe("nextpressMethods", () => {
  test("register fills every method", () => {
    registerNextpressMethods();

    expect(Object.keys(globalThis.__NEXTPRESS_METHODS__ ?? {}).sort()).toEqual([
      "addCdnTag",
      "addPageTerms",
      "callServerActionOnServer",
      "cdnPurgeAllPages",
      "checkNpFormSubmission",
      "clearRateLimit",
      "commitFiles",
      "commitFormFiles",
      "commitUploadedFiles",
      "createFileUpload",
      "createPageDocument",
      "createTerm",
      "currentUser",
      "currentUserCan",
      "deleteObject",
      "deletePrivateObject",
      "deleteSiteOption",
      "deleteSiteOptions",
      "formatSiteDate",
      "formatSiteDateTime",
      "formatSiteTime",
      "getChildTerms",
      "getFormById",
      "getFormByName",
      "getMenu",
      "getPageById",
      "getPagesByPageType",
      "getPagesForTaxonomy",
      "getPagesForTerm",
      "getSiteOption",
      "getSpecialPage",
      "getSpecialPageRoute",
      "getTaxonomyOptions",
      "getTaxonomyTerms",
      "getTerm",
      "hashedClientIp",
      "hitRateLimit",
      "listPageTypes",
      "listTaxonomies",
      "lockFileUploadsForUpdate",
      "nextpressIcon",
      "nextpressMail",
      "presignFile",
      "presignNextpressFormFields",
      "presignPrivateDownload",
      "presignUploadTicket",
      "purgeCdnTag",
      "putObject",
      "putObjectBody",
      "putPrivateObject",
      "readObject",
      "readPrivateObject",
      "requestCdnPurgeEverything",
      "requestCdnTagPurge",
      "saveTemplateContent",
      "searchPagesByTitle",
      "submitForm",
      "uniqueSlug",
      "updateSiteOption",
      "updateSiteOptions",
      "validateFields",
      "verifyBotDetection",
      "waitForUploadConfirmation",
    ]);
  });

  test("a barrel wrapper runs the stored method with its arguments", async () => {
    registerNextpressMethods();
    vi.mocked(hostGetMenu).mockResolvedValue([]);
    vi.mocked(hostGetSiteOption).mockResolvedValue("Site");

    await expect(getMenu("primary")).resolves.toEqual([]);
    await expect(getSiteOption("site.name", "")).resolves.toBe("Site");

    expect(hostGetMenu).toHaveBeenCalledWith("primary");
    expect(hostGetSiteOption).toHaveBeenCalledWith("site.name", "");
  });

  test("a call before register throws", () => {
    expect(() => nextpressMail({ mailName: "welcome", to: "a@b.c" })).toThrow(
      '[nextpress] method "nextpressMail" is not registered'
    );
  });
});
