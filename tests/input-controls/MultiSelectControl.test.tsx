// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import MultiSelectControl from "NextPress/components/input-controls/components/MultiSelectControl";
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
  search = vi.fn(async (text: string) => page([`${text}1`])),
  initial = [] as SelectOption[],
} = {}) {
  const onChange = vi.fn();

  function Harness() {
    const [value, setValue] = useState<SelectOption[] | undefined>(initial);
    return (
      <form>
        <MultiSelectControl
          type="multiselect"
          name="terms"
          value={value}
          loadMore={loadMore}
          search={search}
          listLabel={(entry) => `- ${entry.label}`}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      </form>
    );
  }

  const { container } = render(<Harness />);
  return { loadMore, search, onChange, form: container.querySelector("form")! };
}

async function openList() {
  await act(async () => {
    fireEvent.focus(screen.getByRole("combobox"));
  });
}

async function type(text: string) {
  await act(async () => {
    fireEvent.change(screen.getByRole("combobox"), { target: { value: text } });
  });
}

function rows(): string[] {
  return screen.queryAllByRole("checkbox").map((box) => box.parentElement!.textContent!);
}

test("the first open loads page 1 and Load more appends the next", async () => {
  const { loadMore } = setup();
  await openList();

  expect(loadMore).toHaveBeenCalledWith(1);
  expect(rows()).toEqual(["- A", "- B"]);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  });

  expect(loadMore).toHaveBeenLastCalledWith(2);
  expect(rows()).toEqual(["- A", "- B", "- C"]);
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
});

test("a check adds the option and a chip's x removes it", async () => {
  const { onChange } = setup();
  await openList();

  fireEvent.click(screen.getAllByRole("checkbox")[1]);
  expect(onChange).toHaveBeenLastCalledWith([option("b")]);
  expect(screen.getByRole("button", { name: "Remove B" })).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Remove B" }));
  expect(onChange).toHaveBeenLastCalledWith(undefined);
});

test("a search runs after the delay and replaces the list", async () => {
  vi.useFakeTimers();
  const { search } = setup();
  await openList();

  await type("x");
  expect(search).not.toHaveBeenCalled();

  await act(async () => {
    vi.advanceTimersByTime(300);
  });

  expect(search).toHaveBeenCalledWith("x", 1);
  expect(rows()).toEqual(["- X1"]);
});

test("a cleared search restores the list, and a found item stays a chip only", async () => {
  vi.useFakeTimers();
  const { loadMore } = setup();
  await openList();

  await type("x");
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  fireEvent.click(screen.getAllByRole("checkbox")[0]);

  await type("");

  expect(rows()).toEqual(["- A", "- B"]);
  expect(loadMore).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Remove X1" })).toBeDefined();
});

test("an answer to an older request is ignored", async () => {
  vi.useFakeTimers();
  let finishFirst: (value: MultiSelectPage<SelectOption>) => void = () => {};
  const search = vi.fn((text: string) =>
    text === "slow"
      ? new Promise<MultiSelectPage<SelectOption>>((resolve) => (finishFirst = resolve))
      : Promise.resolve(page(["fast"]))
  );
  setup({ search });
  await openList();

  await type("slow");
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  await type("quick");
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  await act(async () => {
    finishFirst(page(["stale"]));
  });

  expect(rows()).toEqual(["- FAST"]);
});

test("the start value shows as chips and posts as JSON", () => {
  const { form } = setup({ initial: [option("a")] });

  expect(screen.getByRole("button", { name: "Remove A" })).toBeDefined();
  expect(JSON.parse(String(new FormData(form).get("terms")))).toEqual([option("a")]);
});
