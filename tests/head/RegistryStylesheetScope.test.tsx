// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RegistryStylesheetScope } from "NextPress/head/RegistryStylesheetScope";

// Every write to a link's disabled property, by link name.
let writes: Record<string, boolean[]>;

function addLink(name: string, location: string): HTMLLinkElement {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.dataset.nextpressStylesheet = name;
  link.dataset.nextpressLocation = location;

  let disabled = false;
  Object.defineProperty(link, "disabled", {
    get: () => disabled,
    set: (value: boolean) => {
      (writes[name] ??= []).push(value);
      disabled = value;
    },
  });

  document.head.appendChild(link);
  return link;
}

beforeEach(() => {
  writes = {};
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
});

test("the links of the area are on and the links of other areas are off", () => {
  const publicLink = addLink("globals", "client");
  const cpanelLink = addLink("panel", "cpanel");

  render(<RegistryStylesheetScope location="client" />);

  expect(publicLink.disabled).toBe(false);
  expect(cpanelLink.disabled).toBe(true);
});

test("a navigation to another page of the same area does not touch the links", async () => {
  const publicLink = addLink("globals", "client");
  const first = render(<RegistryStylesheetScope location="client" />);
  writes = {};

  first.unmount();
  render(<RegistryStylesheetScope location="client" />);
  await Promise.resolve();

  expect(writes.globals ?? []).toEqual([]);
  expect(publicLink.disabled).toBe(false);
});

test("leaving for an area with no scope turns all the links off", async () => {
  const publicLink = addLink("globals", "client");
  const page = render(<RegistryStylesheetScope location="client" />);

  page.unmount();
  await Promise.resolve();

  expect(publicLink.disabled).toBe(true);
});

test("leaving for another area turns the old links off and the new ones on", async () => {
  const publicLink = addLink("globals", "client");
  const cpanelLink = addLink("panel", "cpanel");
  const page = render(<RegistryStylesheetScope location="client" />);

  page.unmount();
  render(<RegistryStylesheetScope location="cpanel" />);
  await Promise.resolve();

  expect(publicLink.disabled).toBe(true);
  expect(cpanelLink.disabled).toBe(false);
});
