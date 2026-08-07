// @vitest-environment jsdom

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import HtmlElement from "NextPress/page-builder/elements/components/HtmlElement";
import { deferScripts } from "NextPress/page-builder/elements/pendingScripts";

afterEach(cleanup);

// A script runs when the client inserts a fresh, executable copy of it, so the
// test records those insertions in order.
function watchRuns() {
  const runs: string[] = [];
  new MutationObserver((records) => {
    for (const added of records.flatMap((record) => [...record.addedNodes])) {
      if (added instanceof HTMLScriptElement && added.type !== "text/np-pending") {
        runs.push(added.getAttribute("src") ?? added.textContent ?? "");
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  return runs;
}

function live(code: string) {
  const runs = watchRuns();
  const result = render(<HtmlElement settings={{ code }} documentContext="live" />);
  return { ...result, runs };
}

test("scripts run on the live page in document order", async () => {
  const { runs } = live("<p>hi</p><script>/*one*/</script><script>/*two*/</script>");

  await waitFor(() => expect(runs).toEqual(["/*one*/", "/*two*/"]));
});

test("a script with src finishes loading before the next script runs", async () => {
  const { container, runs } = live("<script src='https://cdn.test/lib.js'></script><script>/*after*/</script>");

  await waitFor(() => expect(runs).toEqual(["https://cdn.test/lib.js"]));
  expect(container.querySelector("script[type='text/np-pending']")?.textContent).toBe("/*after*/");

  container.querySelector("script[src]")!.dispatchEvent(new Event("load"));

  await waitFor(() => expect(runs).toEqual(["https://cdn.test/lib.js", "/*after*/"]));
});

test("a script that fails to load does not block the next one", async () => {
  const { container, runs } = live("<script src='https://cdn.test/gone.js'></script><script>/*after*/</script>");

  await waitFor(() => expect(runs).toHaveLength(1));
  container.querySelector("script[src]")!.dispatchEvent(new Event("error"));

  await waitFor(() => expect(runs).toHaveLength(2));
});

test("each script runs one time, even when the element renders again", async () => {
  const { rerender, runs } = live("<script>/*once*/</script>");
  await waitFor(() => expect(runs).toEqual(["/*once*/"]));

  rerender(<HtmlElement settings={{ code: "<script>/*once*/</script>" }} documentContext="live" />);

  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(runs).toEqual(["/*once*/"]);
});

test("a script keeps its own type", async () => {
  const { container } = live('<script type="application/ld+json">{"a":1}</script>');

  await waitFor(() =>
    expect(container.querySelector('script[type="application/ld+json"]')?.textContent).toBe('{"a":1}')
  );
});

test("deferred markup carries the original type in data-np-type", () => {
  expect(deferScripts('<script type="module" src="/a.js"></script>')).toBe(
    '<script type="text/np-pending" data-np-type="module" src="/a.js"></script>'
  );
});

test("a script-like string in a comment or an attribute value is left alone", () => {
  const comment = "<!-- <script>x</script> --><p>hi</p>";
  const attribute = '<p title="<script>x</script>" data-a="<script type=module>">hi</p>';

  expect(deferScripts(comment)).toBe(comment);
  expect(deferScripts(attribute)).toBe(attribute);
});

test("a type= inside another attribute value does not become the script type", () => {
  expect(deferScripts('<script data-x="a type=b"></script>')).toBe(
    '<script type="text/np-pending" data-x="a type=b"></script>'
  );
});

test("only the real script after a comment is deferred", () => {
  expect(deferScripts("<!-- <script>a</script> --><script>b</script>")).toBe(
    '<!-- <script>a</script> --><script type="text/np-pending">b</script>'
  );
});

test("the canvas shows the markup without its JavaScript and says so", () => {
  const { container, getByText } = render(
    <HtmlElement
      settings={{ code: '<p onclick="x()">hi <a href="javascript:x()">go</a></p><script>void 0</script>' }}
      documentContext="builder"
    />
  );

  expect(container.querySelector(".np-core-html__content")?.innerHTML).toBe("<p>hi <a>go</a></p>");
  expect(getByText("Scripts run on the live page").className).toContain("np-core-html__notice");
});

test("the canvas shows no notice when nothing was removed", () => {
  const { container } = render(<HtmlElement settings={{ code: "<p>hi</p>" }} documentContext="builder" />);

  expect(container.querySelector(".np-core-html__notice")).toBeNull();
});
