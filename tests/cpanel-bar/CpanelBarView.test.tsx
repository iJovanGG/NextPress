// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import CpanelBarView from "NextPress/cpanel-bar/CpanelBarView";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

afterEach(cleanup);

function renderBar() {
  const user = { id: "u1", name: "Ada", email: "ada@example.com" };
  return render(<CpanelBarView user={user} items={[]} initialTheme={undefined} />);
}

test("each icon of the bar has its own size, so it is small before the CSS loads", () => {
  const { container } = renderBar();

  const icons = [...container.querySelectorAll("svg")];

  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) {
    expect(icon.getAttribute("width")).toBe("16");
    expect(icon.getAttribute("height")).toBe("16");
  }
});
