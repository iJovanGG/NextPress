import { describe, expect, test } from "vitest";
import { extensionOf, fileIconSvg } from "NextPress/icons/fileIcon";

function labelOf(svg: string): string | undefined {
  return svg.match(/<text[^>]*>([^<]*)<\/text>/)?.[1];
}

describe("extensionOf", () => {
  test.each([
    ["report.pdf", "pdf"],
    ["archive.tar.gz", "gz"],
    ["README", ""],
  ])("%s gives %j", (filename, extension) => {
    expect(extensionOf(filename)).toBe(extension);
  });
});

describe("fileIconSvg", () => {
  test.each([
    ["pdf", "PDF"],
    [".pdf", "PDF"],
    [".TxT", "TXT"],
  ])("writes %s as %s", (extension, label) => {
    expect(labelOf(fileIconSvg(extension))).toBe(label);
  });

  test("cuts a long extension to four characters", () => {
    expect(labelOf(fileIconSvg("jpeg2000"))).toBe("JPEG");
  });

  test("keeps markup out of the code", () => {
    const svg = fileIconSvg('"><script>alert(1)</script>');

    expect(svg).not.toContain("<script");
    expect(labelOf(svg)).toBe("SCRI");
  });

  test("an empty extension gives a page with no label bar", () => {
    const svg = fileIconSvg("");

    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("<mask");
  });

  test("is one svg element", () => {
    const svg = fileIconSvg("pdf");

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
  });
});
