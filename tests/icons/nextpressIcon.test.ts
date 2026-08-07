import { describe, expect, test } from "vitest";
import { nextpressIcon } from "NextPress/icons/nextpressIcon";

const base = { name: "academic-cap", width: 24, height: 24, color: "" };

describe("nextpressIcon", () => {
  test("an outline icon has the size and strokes in currentColor", () => {
    const svg = nextpressIcon({ ...base, width: 40, height: 30 });

    expect(svg).toMatch(/^<svg\b[^>]*\swidth="40"/);
    expect(svg).toMatch(/^<svg\b[^>]*\sheight="30"/);
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke="currentColor"');
  });

  test("a solid icon has the suffix -solid and fills in currentColor", () => {
    const svg = nextpressIcon({ ...base, name: "academic-cap-solid" });

    expect(svg).toContain('fill="currentColor"');
    expect(svg).not.toContain('stroke="currentColor"');
  });

  test("the outline and the solid icon of one name differ", () => {
    expect(nextpressIcon(base)).not.toBe(nextpressIcon({ ...base, name: "academic-cap-solid" }));
  });

  test("the root svg has one width and one height only", () => {
    const root = nextpressIcon(base).match(/^<svg\b[^>]*>/)![0];

    expect(root.match(/\swidth=/g)).toHaveLength(1);
    expect(root.match(/\sheight=/g)).toHaveLength(1);
  });

  test("a color becomes a style on the root svg", () => {
    expect(nextpressIcon({ ...base, color: "#ff0000" })).toMatch(/^<svg\b[^>]*\sstyle="color: #ff0000"/);
  });

  test("a site color keeps its var()", () => {
    expect(nextpressIcon({ ...base, color: "var(--color-primary)" })).toContain('style="color: var(--color-primary)"');
  });

  test("an empty color adds no style", () => {
    expect(nextpressIcon(base)).not.toContain("style=");
  });

  test("a color cannot leave the style attribute", () => {
    const svg = nextpressIcon({ ...base, color: 'red"><script>alert(1)</script>' });

    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&quot;");
  });

  test("a color with replacement patterns is kept as text", () => {
    const plain = nextpressIcon(base);

    for (const color of ["$'", "$&", "$`", "$$", "red\"$'"]) {
      const svg = nextpressIcon({ ...base, color });
      const root = svg.match(/^<svg[^>]*>/)![0];

      expect(root.match(/\sstyle="/g)).toHaveLength(1);
      expect(svg.match(/<svg/g)).toHaveLength(1);
      // The color adds a few characters. A pattern that copied the SVG into the attribute would double it.
      expect(svg.length).toBeLessThan(plain.length + 60);
    }
  });

  test("it returns an empty string for undefined", () => {
    expect(nextpressIcon(undefined)).toBe("");
  });

  test("it returns an empty string for an empty name", () => {
    expect(nextpressIcon({ ...base, name: "" })).toBe("");
  });

  test("it returns an empty string for an unknown name", () => {
    expect(nextpressIcon({ ...base, name: "no-such-icon" })).toBe("");
  });

  test("a name cannot reach a file outside the package", () => {
    expect(nextpressIcon({ ...base, name: "../../../package" })).toBe("");
  });
});

describe("a stored value that does not have the shape", () => {
  const broken = (part: Record<string, unknown>) => nextpressIcon({ ...base, ...part } as never);

  test("a size that is not a whole number of 1 or more becomes 24", () => {
    for (const size of [0, -3, 2.5, "40", '1" onload="x', null, undefined, Number.NaN]) {
      const root = broken({ width: size, height: size }).match(/^<svg[^>]*>/)![0];

      expect(root).toContain('width="24"');
      expect(root).toContain('height="24"');
    }
  });

  test("a color that is not text adds no style", () => {
    expect(broken({ color: 5 })).not.toContain("style=");
    expect(broken({ color: { value: "red" } })).not.toContain("style=");
  });

  test("a name that is not text gives an empty string", () => {
    expect(broken({ name: 5 })).toBe("");
    expect(broken({ name: null })).toBe("");
  });

  test("a value that is not an object gives an empty string", () => {
    expect(nextpressIcon("academic-cap" as never)).toBe("");
    expect(nextpressIcon(null as never)).toBe("");
  });
});

describe("nextpressIcon stroke width", () => {
  test("an outline icon has a stroke width of 1.5 when none is set", () => {
    expect(nextpressIcon(base)).toMatch(/^<svg\b[^>]*\sstroke-width="1.5"/);
  });

  test("an outline icon takes the stroke width of the setting", () => {
    expect(nextpressIcon({ ...base, strokeWidth: 2.25 })).toMatch(/^<svg\b[^>]*\sstroke-width="2.25"/);
  });

  test("a stroke width that is not above 0 takes the default", () => {
    expect(nextpressIcon({ ...base, strokeWidth: 0 })).toContain('stroke-width="1.5"');
    expect(nextpressIcon({ ...base, strokeWidth: Number.NaN })).toContain('stroke-width="1.5"');
  });

  test("a solid icon has no stroke width", () => {
    expect(nextpressIcon({ ...base, name: "academic-cap-solid", strokeWidth: 3 })).not.toContain("stroke-width");
  });
});
