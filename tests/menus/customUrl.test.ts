import { describe, expect, test } from "vitest";
import { customUrlError } from "NextPress/menus/customUrl";

describe("customUrlError", () => {
  test.each([
    "http://example.com",
    "HTTPS://example.com/a?b=1",
    "mailto:a@example.com",
    "tel:+123",
    "/about",
    "#",
    "  /padded  ",
  ])("accepts %s", (url) => {
    expect(customUrlError(url)).toBeNull();
  });

  test.each(["", "example.com", "javascript:alert(1)", "JavaScript:alert(1)", "//evil.com", "ftp://x"])(
    "refuses %j",
    (url) => {
      expect(customUrlError(url)).not.toBeNull();
    }
  );
});
