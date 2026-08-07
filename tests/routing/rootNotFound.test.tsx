import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

vi.mock("NextPress/routing/PublicPage", () => ({ default: () => null, publicPageMetadata: async () => ({}) }));
vi.mock("NextPress/routing/DefaultSpecialPage", () => ({ default: () => null }));
// The not-found type shows nothing, as when its default file is broken.
vi.mock("NextPress/special-pages/lookupSpecialPage", () => ({
  lookupSpecialPage: async () => null,
}));
vi.mock("NextPress/head/siteSettings", () => ({
  getSiteSettings: async () => ({ siteName: "NextPress", description: "" }),
}));

const { default: NotFound, generateMetadata } = await import("../../app/not-found");

test("the 404 page shows its own text when the not-found type shows nothing", async () => {
  const html = renderToStaticMarkup(await NotFound());

  expect(html).toContain("Page not found");
  expect(html).toContain("The page that you want does not exist.");
});

test("the 404 page keeps a Not found title when the not-found type shows nothing", async () => {
  const metadata = await generateMetadata();

  expect(JSON.stringify(metadata.title)).toContain("Not found");
});
