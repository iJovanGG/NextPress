// Ordered: each of these impersonates the one below it in its UA string, so the
// first match wins and Chrome must be tried after Edge and Opera.
const BROWSERS: [RegExp, string][] = [
  [/Edg[eA]?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];

// iPhone and iPad before Mac: both carry "Mac OS X".
const PLATFORMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

const MAX_RAW = 60;

function match(candidates: [RegExp, string][], ua: string): string | undefined {
  return candidates.find(([pattern]) => pattern.test(ua))?.[1];
}

// Recognising neither half leaves the raw string: a truncated UA still tells
// someone which device they are looking at, where "Unknown" tells them nothing.
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";

  const browser = match(BROWSERS, ua);
  const platform = match(PLATFORMS, ua);

  if (browser && platform) return `${browser} on ${platform}`;
  if (browser) return browser;
  if (platform) return platform;

  return ua.length > MAX_RAW ? `${ua.slice(0, MAX_RAW)}...` : ua;
}
