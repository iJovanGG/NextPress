import { beforeAll, describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import IconElement from "NextPress/page-builder/elements/components/IconElement";
import { coreElementSettings, coreElementStyleSettings } from "NextPress/page-builder/elements/settings";
import { loadIconData } from "NextPress/page-builder/elements/iconData";
import { registerCorePageElements } from "../../helpers/testAddon";
import { elementRule } from "../../helpers/elementCss";

// What a visitor's HTML holds for the icon element. The core loader runs for real: it reads the
// icon files of the package and nothing else.
beforeAll(registerCorePageElements);

const ICON = { name: "academic-cap", width: 40, height: 30, color: "#ff0000" };

function node(settings: Record<string, unknown>): CanvasNode {
  return { key: "icon-1", elementId: coreElementId("icon"), props: {}, settings, children: [] };
}

async function html(settings: Record<string, unknown>) {
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node(settings)])}</>);
}

describe("the icon element", () => {
  test("shows the icon at its size and in its color", async () => {
    const markup = await html({ icon: ICON });

    expect(markup).toMatch(/<svg[^>]*\swidth="40"/);
    expect(markup).toMatch(/<svg[^>]*\sheight="30"/);
    expect(markup).toContain('style="color: #ff0000"');
    expect(markup).toContain('viewBox="0 0 24 24"');
  });

  test("shows a solid icon", async () => {
    expect(await html({ icon: { ...ICON, name: "academic-cap-solid" } })).toContain('fill="currentColor"');
  });

  test("hides the icon from screen readers", async () => {
    expect(await html({ icon: ICON })).toContain('aria-hidden="true"');
  });

  test("has no title setting", () => {
    expect(coreElementSettings.icon.map((field) => field.key)).toEqual(["icon", "link", "newTab"]);
  });

  test("an icon with no color has no style", async () => {
    expect(await html({ icon: { ...ICON, color: "" } })).not.toContain("style=");
  });

  test("a link wraps the icon", async () => {
    const markup = await html({ icon: ICON, link: "/pricing" });

    expect(markup).toMatch(/<a [^>]*href="\/pricing"[^>]*><div[^>]*><svg/);
    expect(markup).not.toContain("target=");
  });

  test("the new tab option opens the link in a new tab", async () => {
    const markup = await html({ icon: ICON, link: "https://example.com", newTab: true });

    expect(markup).toContain('target="_blank"');
    expect(markup).toContain('rel="noopener"');
  });

  test("a link that is not allowed gives no link", async () => {
    expect(await html({ icon: ICON, link: "javascript:alert(1)" })).not.toContain("<a ");
  });

  test("the alignment variable sets where the icon sits", async () => {
    const markup = await html({ icon: ICON });

    expect(markup).toContain("np-core-icon__align");
    expect(elementRule(".np-core-icon__align")).toContain("justify-content: var(--np-icon-align, start)");
    expect(coreElementStyleSettings.icon.map((field) => field.key)).toEqual(["align"]);
  });

  // The renderer wraps every element in its own box, so an empty element leaves that box only.
  const EMPTY = '<div class="np-core-icon"></div>';

  test("an empty icon shows nothing on the live page", async () => {
    expect(await html({})).toBe(EMPTY);
    expect(await html({ icon: { ...ICON, name: "" } })).toBe(EMPTY);
  });

  test("an icon that is not in the library shows nothing on the live page", async () => {
    expect(await html({ icon: { ...ICON, name: "no-such-icon" } })).toBe(EMPTY);
  });

  test("an empty icon shows a hint in the builder", () => {
    const markup = renderToStaticMarkup(<IconElement settings={{}} initialData={{ svg: "" }} documentContext="builder" />);

    expect(markup).toContain("Select an icon");
  });

  test("a stored size that is not whole pixels cannot reach the attributes", async () => {
    const markup = await html({ icon: { ...ICON, width: '1" onload="x', height: -4 } });

    expect(markup).not.toContain("onload");
    expect(markup).toMatch(/<svg[^>]*\swidth="24"/);
    expect(markup).toMatch(/<svg[^>]*\sheight="24"/);
  });
});

describe("loadIconData", () => {
  const context = (settings: Record<string, unknown>) => ({
    settings,
    params: {},
    searchParams: {},
    documentContext: "builder" as const,
  });

  test("returns the SVG code of the icon setting", async () => {
    const data = (await loadIconData(context({ icon: ICON }))) as { svg: string };

    expect(data.svg).toMatch(/^<svg\b/);
  });

  test("returns an empty string when there is no icon", async () => {
    expect(await loadIconData(context({}))).toEqual({ svg: "" });
  });
});
