import { describe, expect, test } from "vitest";
import { describeUserAgent } from "NextPress/helpers/userAgent";

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EDGE_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const FIREFOX_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1";

describe("describeUserAgent", () => {
  test("names the browser and the platform", () => {
    expect(describeUserAgent(CHROME_WINDOWS)).toBe("Chrome on Windows");
    expect(describeUserAgent(FIREFOX_LINUX)).toBe("Firefox on Linux");
    expect(describeUserAgent(SAFARI_MAC)).toBe("Safari on macOS");
  });

  // Each of these carries the other's token, so only the order separates them.
  test("prefers the impersonator over what it impersonates", () => {
    expect(describeUserAgent(EDGE_WINDOWS)).toBe("Edge on Windows");
    expect(describeUserAgent(SAFARI_IPHONE)).toBe("Safari on iPhone");
  });

  test("falls back to whichever half it recognised", () => {
    expect(describeUserAgent("curl/8.4.0 (Windows)")).toBe("Windows");
    expect(describeUserAgent("Firefox/1.0")).toBe("Firefox");
  });

  test("keeps an unrecognised string, truncating a long one", () => {
    expect(describeUserAgent("curl/8.4.0")).toBe("curl/8.4.0");
    expect(describeUserAgent("x".repeat(80))).toBe(`${"x".repeat(60)}...`);
  });

  test("an absent user agent is not a device", () => {
    expect(describeUserAgent(null)).toBe("Unknown device");
    expect(describeUserAgent("")).toBe("Unknown device");
  });
});
