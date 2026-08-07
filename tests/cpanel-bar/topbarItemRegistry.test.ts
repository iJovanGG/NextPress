import { afterEach, expect, test } from "vitest";
import type { TopbarItemDeclaration } from "NextPress/cpanel-bar/topbarItemRegistry";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const registry = () => nextpressRegistries.topbarItems;

const withItems = (name: string, topbarItems: TopbarItemDeclaration[]) =>
  testAddon(name, { topbarItems });

const item = (overrides: Partial<TopbarItemDeclaration> = {}): TopbarItemDeclaration => ({
  name: "orders",
  targetType: ["pageType:product"],
  process: "file:x.mjs;function:y",
  ...overrides,
});

afterEach(() => {
  registry().unregisterAddon("plugin:a");
  registry().unregisterAddon("plugin:b");
});

test("valid declarations are accepted, including a page type no addon declares yet", () => {
  expect(
    registry().findConflicts(
      withItems("a", [
        item(),
        item({ name: "everywhere", targetType: "*" }),
        item({ name: "all-by-list", targetType: ["*"] }),
        item({ name: "unknown-type", targetType: ["pageType:notDeclaredAnywhere"] }),
        item({ name: "core-style", process: () => undefined }),
      ])
    )
  ).toEqual([]);
});

test("each broken field rule is reported", () => {
  const conflicts = (entry: Partial<TopbarItemDeclaration>) =>
    registry().findConflicts(withItems("a", [entry as TopbarItemDeclaration]));

  expect(conflicts(item({ name: " " }))).toEqual(["topbar item without a name"]);
  expect(conflicts(item({ targetType: [] }))).toEqual([
    'topbar item "orders": targetType must be "*" or a list of targets',
  ]);
  expect(conflicts(item({ targetType: ["*", "pageType:product"] }))).toEqual([
    'topbar item "orders": targetType may not mix "*" with other targets',
  ]);
  expect(conflicts(item({ targetType: ["product"] }))).toEqual([
    'topbar item "orders": targetType entry "product" must be "pageType:<name>"',
  ]);
  expect(conflicts(item({ targetType: ["pageType:"] }))).toEqual([
    'topbar item "orders": targetType entry "pageType:" must be "pageType:<name>"',
  ]);
  expect(conflicts(item({ targetType: ["taxonomy:category"] }))).toEqual([
    'topbar item "orders": targetType entry "taxonomy:category" must be "pageType:<name>"',
  ]);
  expect(conflicts(item({ targetType: undefined }))).toEqual([
    'topbar item "orders": targetType must be "*" or a list of targets',
  ]);
  expect(conflicts(item({ process: "nonsense" }))).toEqual([
    'topbar item "orders": process must be "file:<path>;function:<export>" or a function',
  ]);
});

test("a duplicate name in one manifest is reported", () => {
  expect(registry().findConflicts(withItems("a", [item(), item()]))).toEqual([
    'duplicate topbar item: "orders"',
  ]);
});

test("a name another owner holds is reported, and the same owner may register again", () => {
  const first = withItems("a", [item()]);
  expect(registry().findConflicts(first)).toEqual([]);
  registry().register(first);

  expect(registry().findConflicts(withItems("b", [item()]))).toEqual([
    'topbar item "orders" is already registered',
  ]);
  expect(registry().findConflicts(first)).toEqual([]);
});

test("a name is free again once its owner is unregistered", () => {
  registry().register(withItems("a", [item()]));
  registry().unregisterAddon("plugin:a");

  expect(registry().findConflicts(withItems("b", [item()]))).toEqual([]);
});
