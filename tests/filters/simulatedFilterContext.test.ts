import { expect, test } from "vitest";
import { buildSimulatedFilterContext } from "NextPress/filters/filterContext";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

const PAGE = {
  id: 3,
  title: "T",
  slug: "t",
  authorId: "a",
  pageType: "page",
  status: "draft",
  createdAt: new Date("2026-02-03T04:05:06.000Z"),
  meta: { "core:noIndex": true },
} as SimulatedPageContext["page"];

test("the simulated page becomes the filter context page, with meta as options", () => {
  const context = buildSimulatedFilterContext({ page: PAGE });

  expect(context).toEqual({
    page: {
      id: 3,
      title: "T",
      slug: "t",
      authorId: "a",
      pageType: "page",
      status: "draft",
      createdAt: "2026-02-03T04:05:06.000Z",
      options: { "core:noIndex": true },
    },
  });
});

test("the simulated user keeps its role and capabilities", () => {
  const context = buildSimulatedFilterContext({
    page: PAGE,
    user: { userId: "u", role: "editor", caps: ["edit"] },
  });

  expect(context.user).toEqual({ userId: "u", role: "editor", caps: ["edit"] });
});

test("the simulated page copies templateName and specialType when present", () => {
  const context = buildSimulatedFilterContext({ page: { ...PAGE, templateName: "post", specialType: "404" } });

  expect(context.page.templateName).toBe("post");
  expect(context.page.specialType).toBe("404");
});

test("the simulated page leaves templateName and specialType out when absent", () => {
  const { page } = buildSimulatedFilterContext({ page: PAGE });

  expect(page).not.toHaveProperty("templateName");
  expect(page).not.toHaveProperty("specialType");
});
