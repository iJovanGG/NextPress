import { expect, test } from "vitest";
import type { RouteMatch } from "NextPress/db/queries/routes";
import type { RouteType } from "NextPress/db/schema/routes";
import { rankRouteMatches } from "NextPress/routing/rankRouteMatches";

// The lookup returns every record that shares a url, so which one serves it is
// decided here. Plain matches stand in for the query's records.

let nextId = 1;
function match(
  targetType: string,
  targetId: number | null,
  routeType: RouteType = "canonical",
  updatedAt = new Date(0),
  fallback: { targetType: string; path: string } | null = null
): RouteMatch {
  return {
    id: nextId++,
    refId: null,
    slug: "post",
    routeType,
    targetType,
    targetId,
    redirectPath: routeType === "redirect" ? "elsewhere" : null,
    fallbackTargetType: fallback?.targetType ?? null,
    fallbackPath: fallback?.path ?? null,
    updatedAt,
  };
}

const allActive = () => true;

function targetTypes(matches: RouteMatch[]): string[] {
  return matches.map((m) => m.targetType);
}

test("among canonical records a core page beats a typed page; a type root is dropped", () => {
  const ranked = rankRouteMatches(
    [
      match("pageTypeRoot:blogPost", null),
      match("pageType:blogPost", 3),
      match("pageType:page", 7),
    ],
    allActive
  );

  expect(targetTypes(ranked)).toEqual(["pageType:page", "pageType:blogPost"]);
});

test("canonical beats fallback, which beats redirect", () => {
  const ranked = rankRouteMatches(
    [
      match("pageType:page", 7, "redirect"),
      match("fallbackPageTax:post:category", 4, "fallback"),
      match("pageType:blogPost", 3, "canonical"),
    ],
    allActive
  );

  expect(ranked.map((m) => m.routeType)).toEqual(["canonical", "fallback", "redirect"]);
});

test("among records of the same kind, the most recently touched wins", () => {
  const older = match("pageType:page", 7, "redirect", new Date(1000));
  const newer = match("pageType:page", 7, "redirect", new Date(2000));

  const ranked = rankRouteMatches([older, newer], allActive);

  expect(ranked.map((m) => m.id)).toEqual([newer.id, older.id]);
});

test("a core page shadows a typed page at one url, then the redirect it leaves loses to a newer one", () => {
  // Step 1: a core page and a typed page share a url; the core page wins.
  const corePage = match("pageType:page", 7, "canonical", new Date(1000));
  const typedPage = match("pageType:blogPost", 3, "canonical", new Date(1000));
  expect(targetTypes(rankRouteMatches([corePage, typedPage], allActive))).toEqual([
    "pageType:page",
    "pageType:blogPost",
  ]);

  // Step 2: the core page moves away, leaving a redirect. The typed page's own
  // canonical record, still on this url, now wins over that redirect.
  const corePageRedirect = match("pageType:page", 7, "redirect", new Date(2000));
  expect(
    rankRouteMatches([corePageRedirect, typedPage], allActive).map((m) => m.routeType)
  ).toEqual(["canonical", "redirect"]);

  // Step 3: the typed page also moves away, leaving a second, newer redirect.
  // The two redirects now share the url; the newer one wins.
  const typedPageRedirect = match("pageType:blogPost", 3, "redirect", new Date(3000));
  const ranked = rankRouteMatches([corePageRedirect, typedPageRedirect], allActive);
  expect(ranked.map((m) => m.id)).toEqual([typedPageRedirect.id, corePageRedirect.id]);
});

test("a type's root is dropped even when it is the only match, and the type is active", () => {
  const ranked = rankRouteMatches([match("pageTypeRoot:blogPost", null)], allActive);

  expect(ranked).toEqual([]);
});

test("an inactive type's records are dropped, so they cannot shadow an active type", () => {
  const ranked = rankRouteMatches(
    [
      match("pageType:oldBlog", 3),
      match("pageTypeRoot:oldBlog", null),
      match("pageType:blogPost", 4),
    ],
    (type) => type === "pageType:blogPost"
  );

  expect(targetTypes(ranked)).toEqual(["pageType:blogPost"]);
});

test("a redirect of an inactive type is dropped", () => {
  const older = match("pageType:page", 7, "redirect", new Date(1000));
  const newerFromInactiveType = match("pageType:oldBlog", 3, "redirect", new Date(2000));

  const ranked = rankRouteMatches(
    [older, newerFromInactiveType],
    (type) => type === "pageType:page"
  );

  expect(ranked.map((m) => m.id)).toEqual([older.id]);
});

test("a redirect left by a renamed type root is kept, unlike a canonical root record", () => {
  const ranked = rankRouteMatches([match("pageTypeRoot:blogPost", null, "redirect")], allActive);

  expect(ranked.map((m) => m.routeType)).toEqual(["redirect"]);
});

test("taxonomy root and term records are kept -- they render an archive", () => {
  const ranked = rankRouteMatches(
    [
      match("taxonomyRoot:category", null),
      match("taxonomy:category", 4),
      match("pageType:page", 7),
    ],
    allActive
  );

  expect(targetTypes(ranked).sort()).toEqual(["pageType:page", "taxonomy:category", "taxonomyRoot:category"]);
});

test("an inactive canonical record with an active fallback redirects to the fallback's url", () => {
  const underTerm = match("pageTax:post:category", 5, "canonical", new Date(0), {
    targetType: "fallbackPageTax:post:category",
    path: "post/hello",
  });

  const ranked = rankRouteMatches(
    [underTerm],
    (type) => type === "fallbackPageTax:post:category"
  );

  expect(ranked).toMatchObject([{ id: underTerm.id, routeType: "redirect", redirectPath: "post/hello" }]);
});

test("the fallback redirect ranks as its canonical record, ahead of an old url", () => {
  const oldUrl = match("pageType:page", 7, "redirect", new Date(2000));
  const underTerm = match("pageTax:post:category", 5, "canonical", new Date(0), {
    targetType: "fallbackPageTax:post:category",
    path: "post/hello",
  });

  const ranked = rankRouteMatches(
    [oldUrl, underTerm],
    (type) => type !== "pageTax:post:category"
  );

  expect(ranked.map((m) => m.id)).toEqual([underTerm.id, oldUrl.id]);
});

test("an inactive canonical record whose fallback is inactive too is dropped", () => {
  const underTerm = match("pageTax:post:category", 5, "canonical", new Date(0), {
    targetType: "fallbackPageTax:post:category",
    path: "post/hello",
  });

  expect(rankRouteMatches([underTerm], () => false)).toEqual([]);
});
