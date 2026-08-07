// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import BuilderShell from "NextPress/page-builder/components/BuilderShell";
import ContainerElementBuilder from "NextPress/page-builder/elements/components/ContainerElement.builder";
import ChildrenWrapperBuilder from "NextPress/page-builder/elements/components/ChildrenWrapper.builder";
import BuilderDragContext from "NextPress/page-builder/canvas/BuilderDragContext";

afterEach(cleanup);

function nested(selected: string[], link?: string) {
  const select = (id: string) => () => selected.push(id);
  return (
    <ContainerElementBuilder elementId="outer" onSelect={select("outer")}>
      <ContainerElementBuilder
        elementId="inner"
        onSelect={select("inner")}
        settings={link === undefined ? {} : { htmlTag: "a", link }}
      >
        <BuilderShell elementId="button" label="Button" onSelect={select("button")}>
          {link === undefined ? <a href="https://example.com">Go</a> : <span>Go</span>}
        </BuilderShell>
        <span>Container text</span>
      </ContainerElementBuilder>
    </ContainerElementBuilder>
  );
}

test("a click on a link inside nested containers selects the element that holds the link", () => {
  const selected: string[] = [];
  render(nested(selected));

  const event = fireEvent.click(screen.getByText("Go"));

  expect(selected).toEqual(["button"]);
  expect(event).toBe(false);
});

test("a click on a child of a link container selects that child", () => {
  const selected: string[] = [];
  render(nested(selected, "/page"));

  fireEvent.click(screen.getByText("Go"));

  expect(selected).toEqual(["button"]);
});

test("a click on the link container outside its children selects the link container", () => {
  const selected: string[] = [];
  render(nested(selected, "/page"));

  const event = fireEvent.click(screen.getByText("Container text"));

  expect(selected).toEqual(["inner"]);
  expect(event).toBe(false);
});

test("a chrome button of a selected link container works", () => {
  const onRemove = vi.fn();
  render(
    <ContainerElementBuilder elementId="box" label="Box" selected onSelect={() => {}} onRemove={onRemove} settings={{ htmlTag: "a", link: "/page" }}>
      <span>Inside</span>
    </ContainerElementBuilder>
  );

  const event = fireEvent.click(screen.getByRole("button", { name: "Remove Box" }));

  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(event).toBe(false);
});

test("a middle click on a link does not navigate", () => {
  render(nested([], "/page"));

  expect(fireEvent(screen.getByText("Go"), new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }))).toBe(false);
});

test("a click on an element that is not a link selects that element", () => {
  const onSelect = vi.fn();
  render(
    <ContainerElementBuilder elementId="outer" onSelect={() => {}}>
      <BuilderShell elementId="text" label="Text" onSelect={onSelect}>
        <p>Plain</p>
      </BuilderShell>
    </ContainerElementBuilder>
  );

  fireEvent.click(screen.getByText("Plain"));

  expect(onSelect).toHaveBeenCalledTimes(1);
});

describe("a right click", () => {
  function rightClick(target: Element) {
    const event = fireEvent.contextMenu(target, { clientX: 30, clientY: 40 });
    return { event };
  }

  function nestedMenu(open: (id: string) => (at: { x: number; y: number }) => void) {
    return (
      <ContainerElementBuilder elementId="outer" onSelect={() => {}} onOpenMenu={open("outer")}>
        <ContainerElementBuilder elementId="inner" onSelect={() => {}} onOpenMenu={open("inner")}>
          <BuilderShell elementId="button" label="Button" onSelect={() => {}} onOpenMenu={open("button")}>
            <span>Go</span>
          </BuilderShell>
          <input aria-label="Field" />
          <span>Container text</span>
        </ContainerElementBuilder>
      </ContainerElementBuilder>
    );
  }

  test("opens the menu of the innermost element at the mouse and blocks the browser menu", () => {
    const opened: unknown[] = [];
    render(nestedMenu((id) => (at) => opened.push([id, at])));

    const { event } = rightClick(screen.getByText("Go"));

    expect(opened).toEqual([["button", { x: 30, y: 40 }]]);
    expect(event).toBe(false);
  });

  test("on a container's own space opens that container's menu", () => {
    const opened: string[] = [];
    render(nestedMenu((id) => () => opened.push(id)));

    rightClick(screen.getByText("Container text"));

    expect(opened).toEqual(["inner"]);
  });

  test("keeps the browser menu on a text field", () => {
    const opened: string[] = [];
    render(nestedMenu((id) => () => opened.push(id)));

    const { event } = rightClick(screen.getByLabelText("Field"));

    expect(opened).toEqual([]);
    expect(event).toBe(true);
  });

  test("on the drop text of an empty container opens that container's menu", () => {
    const opened: string[] = [];
    render(
      <BuilderDragContext elementById={() => undefined}>
        <ContainerElementBuilder elementId="box" onSelect={() => {}} onOpenMenu={() => void opened.push("box")}>
          <ChildrenWrapperBuilder>{null}</ChildrenWrapperBuilder>
        </ContainerElementBuilder>
      </BuilderDragContext>
    );

    const { event } = rightClick(screen.getByText("Drop elements here"));

    expect(opened).toEqual(["box"]);
    expect(event).toBe(false);
  });

  test("keeps the browser menu on the chrome badge", () => {
    const opened: string[] = [];
    render(
      <ContainerElementBuilder elementId="box" label="Box" selected onSelect={() => {}} onRemove={() => {}} onOpenMenu={() => void opened.push("box")}>
        <span>Inside</span>
      </ContainerElementBuilder>
    );

    const { event } = rightClick(screen.getByRole("button", { name: "Remove Box" }));

    expect(opened).toEqual([]);
    expect(event).toBe(true);
  });

  test("opens the menu of a locked element that has only a menu", () => {
    const opened: string[] = [];
    render(
      <ContainerElementBuilder elementId="locked" onOpenMenu={() => void opened.push("locked")}>
        <span>Locked</span>
      </ContainerElementBuilder>
    );

    const { event } = rightClick(screen.getByText("Locked"));

    expect(opened).toEqual(["locked"]);
    expect(event).toBe(false);
  });

  test("keeps the browser menu when the element has no menu to show", () => {
    render(
      <ContainerElementBuilder elementId="locked" onOpenMenu={() => false}>
        <span>Locked</span>
      </ContainerElementBuilder>
    );

    const { event } = rightClick(screen.getByText("Locked"));

    expect(event).toBe(true);
  });

  test("keeps the browser menu on an element without a menu", () => {
    render(
      <ContainerElementBuilder elementId="locked">
        <span>Locked</span>
      </ContainerElementBuilder>
    );

    const { event } = rightClick(screen.getByText("Locked"));

    expect(event).toBe(true);
  });
});
