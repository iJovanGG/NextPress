import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import TeamMember from "../../nextpress/themes/nextpress-2026/src/TeamMember";
import { loadTeamMember } from "../../nextpress/themes/nextpress-2026/src/teamMemberData";

// The real module loads the DB client.
vi.mock("nextpress/exports", () => ({
  NextpressMedia: class {},
  nextpressIcon: (setting: { name?: string } | undefined) => (setting?.name ? `<svg data-icon="${setting.name}"></svg>` : ""),
}));

const render = (settings: Record<string, unknown>, initialData?: unknown) =>
  renderToStaticMarkup(<TeamMember settings={settings} initialData={initialData} />);

test("the name, the role and the hover panel show", () => {
  const html = render({ name: "Ana", role: "CEO", heading: "Hello!", description: "Text" });
  expect(html).toContain('<h3 class="np-team__name">Ana</h3>');
  expect(html).toContain('<p class="np-team__role">CEO</p>');
  expect(html).toContain('<p class="np-team__heading">Hello!</p><p class="np-team__description">Text</p>');
});

test("a social icon shows only for a valid URL", () => {
  const html = render({ facebook: "https://facebook.com/ana", linkedin: "javascript:alert(1)", twitter: "" });
  expect(html).toContain('href="https://facebook.com/ana" aria-label="Facebook"');
  expect(html).not.toContain("LinkedIn");
  expect(html).not.toContain('aria-label="X"');
});

test("the loader keeps custom links with a valid URL and an icon", async () => {
  const data = await loadTeamMember({
    settings: {
      links: [
        { icon: { name: "link" }, url: "https://ana.dev", label: "Site" },
        { icon: { name: "link" }, url: "javascript:alert(1)", label: "Bad" },
        { icon: { name: "" }, url: "https://no-icon.dev", label: "No icon" },
      ],
    },
  });
  expect(data.links).toEqual([{ svg: '<svg data-icon="link"></svg>', url: "https://ana.dev", label: "Site" }]);
});

test("a custom link renders its icon and label", () => {
  const html = render({}, { links: [{ svg: "<svg></svg>", url: "mailto:a@b.c", label: "Email" }] });
  expect(html).toContain('href="mailto:a@b.c" aria-label="Email" target="_blank" rel="noopener"><svg></svg></a>');
});

test("the links come in the order LinkedIn, X, Facebook, Instagram, then the custom links", () => {
  const settings = {
    facebook: "https://f.com",
    instagram: "https://i.com",
    twitter: "https://x.com",
    linkedin: "https://l.com",
    dribbble: "https://d.com",
  };
  const html = render(settings, { links: [{ svg: "<svg></svg>", url: "https://own.dev", label: "Own" }] });
  const labels = [...html.matchAll(/aria-label="([^"]+)"/g)].map((match) => match[1]);
  expect(labels).toEqual(["LinkedIn", "X", "Facebook", "Instagram", "Own"]);
});
