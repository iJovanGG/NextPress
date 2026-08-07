// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import SearchSelectControl from "NextPress/components/input-controls/components/SearchSelectControl";
import type {
  MultiSelectPage,
  SelectOption,
} from "NextPress/components/input-controls/types";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function option(value: string): SelectOption {
  return { value, label: value.toUpperCase() };
}

function page(values: string[], hasMore = false): MultiSelectPage<SelectOption> {
  return { options: values.map(option), hasMore };
}

function setup({
  loadMore = vi.fn(async (n: number) => (n === 1 ? page(["a", "b"], true) : page(["c"]))),
  search = vi.fn(async (text: string, _page: number) => page([`${text}1`])),
  initial = undefined as SelectOption | undefined,
  clearable = undefined as boolean | undefined,
  disabled = undefined as boolean | undefined,
  placeholder = undefined as string | undefined,
} = {}) {
  const onChange = vi.fn();

  function Harness() {
    const [value, setValue] = useState<SelectOption | undefined>(initial);
    return (
      <div data-testid="outside">
        <form>
          <SearchSelectControl
            type="searchselect"
            name="page"
            value={value}
            loadMore={loadMore}
            search={search}
            clearable={clearable}
            disabled={disabled}
            placeholder={placeholder}
            listLabel={(entry) => `- ${entry.label}`}
            onChange={(next) => {
              onChange(next);
              setValue(next);
            }}
          />
        </form>
      </div>
    );
  }

  const { container } = render(<Harness />);
  return { loadMore, search, onChange, form: container.querySelector("form")! };
}

function input(): HTMLInputElement {
  return screen.getByRole("combobox") as HTMLInputElement;
}

async function openList() {
  await act(async () => {
    fireEvent.focus(input());
  });
}

async function type(text: string) {
  await act(async () => {
    fireEvent.change(input(), { target: { value: text } });
  });
}

function entries(): string[] {
  return screen.queryAllByRole("option").map((entry) => entry.textContent!);
}

test("the first open loads page 1 and Load more appends the next", async () => {
  const { loadMore } = setup();
  await openList();

  expect(loadMore).toHaveBeenCalledWith(1);
  expect(entries()).toEqual(["- A", "- B"]);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  });

  expect(entries()).toEqual(["- A", "- B", "- C"]);
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
});

test("a click on an option chooses it and closes the list", async () => {
  const { onChange, form } = setup();
  await openList();

  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: "- B" }));
  });

  expect(onChange).toHaveBeenCalledWith(option("b"));
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input().value).toBe("B");
  expect(new FormData(form).get("page")).toBe("b");
});

test("the start value shows as the input text and posts its value", () => {
  const { form } = setup({ initial: option("a") });

  expect(input().value).toBe("A");
  expect(new FormData(form).get("page")).toBe("a");
});

test("with no value the form posts nothing", () => {
  const { form } = setup();

  expect(String(new FormData(form).get("page"))).toBe("");
});

test("opening clears the text and keeps the chosen label as the placeholder", async () => {
  setup({ initial: option("a"), placeholder: "Pick" });
  await openList();

  expect(input().value).toBe("");
  expect(input().placeholder).toBe("A");
});

test("with no value the placeholder is the config one, or Search…", () => {
  setup({ placeholder: "None" });
  expect(input().placeholder).toBe("None");

  cleanup();
  setup();
  expect(input().placeholder).toBe("Search…");
});

test("the chosen option is marked selected, and a click on it only closes the list", async () => {
  const { onChange } = setup({ initial: option("a") });
  await openList();

  expect(screen.getByRole("option", { name: "- A" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("option", { name: "- B" }).getAttribute("aria-selected")).toBe("false");

  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: "- A" }));
  });

  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input().value).toBe("A");
});

test("a search runs after the delay and replaces the list", async () => {
  vi.useFakeTimers();
  const { search } = setup();
  await openList();

  await type("x");
  await type("xy");
  expect(search).not.toHaveBeenCalled();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });

  expect(search).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledWith("xy", 1);
  expect(entries()).toEqual(["- XY1"]);
});

test("a cleared search restores the list", async () => {
  vi.useFakeTimers();
  setup();
  await openList();
  await type("x");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });

  await type("");

  expect(entries()).toEqual(["- A", "- B"]);
});

test("an answer to an older request is ignored", async () => {
  vi.useFakeTimers();
  const answers: Record<string, (value: MultiSelectPage<SelectOption>) => void> = {};
  const search = vi.fn(
    (text: string) =>
      new Promise<MultiSelectPage<SelectOption>>((resolve) => {
        answers[text] = resolve;
      })
  );
  setup({ search });
  await openList();

  await type("x");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  await type("xy");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });

  await act(async () => {
    answers.xy(page(["new"]));
    answers.x(page(["old"]));
  });

  expect(entries()).toEqual(["- NEW"]);
});

test("a load that fails says so", async () => {
  setup({ loadMore: vi.fn(async () => Promise.reject(new Error("down"))) });
  await openList();

  expect(screen.getByText("Could not load.")).toBeDefined();
});

test("an empty result says so", async () => {
  setup({ loadMore: vi.fn(async () => page([])) });
  await openList();

  expect(screen.getByText("No results.")).toBeDefined();
});

test("Escape closes the list, restores the label and does not reach the dialog", async () => {
  const outer = vi.fn();
  document.addEventListener("keydown", outer);
  setup({ initial: option("a") });
  await openList();
  await type("zz");

  await act(async () => {
    fireEvent.keyDown(input(), { key: "Escape" });
  });

  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input().value).toBe("A");
  expect(outer).not.toHaveBeenCalled();
  document.removeEventListener("keydown", outer);
});

test("a click outside closes the list and restores the label", async () => {
  setup({ initial: option("a") });
  await openList();
  await type("zz");

  await act(async () => {
    fireEvent.mouseDown(screen.getByTestId("outside"));
  });

  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input().value).toBe("A");
});

test("the x button clears the value without opening the list", async () => {
  const { onChange, form } = setup({ initial: option("a") });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  });

  expect(onChange).toHaveBeenCalledWith(undefined);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input().value).toBe("");
  expect(String(new FormData(form).get("page"))).toBe("");
});

test("the x button is absent when not clearable, with no value, or disabled", () => {
  setup({ initial: option("a"), clearable: false });
  expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

  cleanup();
  setup();
  expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

  cleanup();
  setup({ initial: option("a"), disabled: true });
  expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
});

test("a disabled control does not open", async () => {
  const { loadMore } = setup({ disabled: true });
  await openList();

  expect(screen.queryByRole("listbox")).toBeNull();
  expect(loadMore).not.toHaveBeenCalled();
});

test("typing in a closed input reopens the list and searches for what was typed", async () => {
  vi.useFakeTimers();
  const { search } = setup({ initial: option("a") });
  await openList();
  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: "- B" }));
  });
  expect(screen.queryByRole("listbox")).toBeNull();

  await type("Bzz");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });

  expect(screen.getByRole("listbox")).toBeDefined();
  expect(input().value).toBe("zz");
  expect(search).toHaveBeenCalledWith("zz", 1);
});

test("the x button closes an open list", async () => {
  setup({ initial: option("a") });
  await openList();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  });

  expect(screen.queryByRole("listbox")).toBeNull();
});

test("a search that is still waiting when the list closes never runs", async () => {
  vi.useFakeTimers();
  const { search } = setup({ initial: option("a") });
  await openList();
  await type("x");

  await act(async () => {
    fireEvent.keyDown(input(), { key: "Escape" });
    await vi.advanceTimersByTimeAsync(300);
  });

  expect(search).not.toHaveBeenCalled();
});

test("Load more on search results appends the next page of the search", async () => {
  vi.useFakeTimers();
  const search = vi.fn(async (text: string, n: number) =>
    n === 1 ? page([`${text}1`], true) : page([`${text}2`])
  );
  setup({ search });
  await openList();
  await type("x");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  });

  expect(search).toHaveBeenLastCalledWith("x", 2);
  expect(entries()).toEqual(["- X1", "- X2"]);
});
