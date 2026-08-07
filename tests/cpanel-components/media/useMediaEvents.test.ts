// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PendingTile } from "NextPress/cpanel-components/media/types";
import { useMediaEvents } from "NextPress/cpanel-components/media/useMediaEvents";

// The stream is stubbed rather than the network, so what is asserted is how many
// connections the hook opens and which ids each one carries -- the "four
// connections for three files" bug was invisible to anything coarser.
const opened: StubSource[] = [];

class StubSource {
  readonly listeners = new Map<string, (event: MessageEvent<string>) => void>();
  closed = 0;

  constructor(readonly url: string) {
    opened.push(this);
  }

  addEventListener(type: string, handler: (event: MessageEvent<string>) => void) {
    this.listeners.set(type, handler);
  }

  close() {
    this.closed += 1;
  }

  emit(type: string, data: string) {
    this.listeners.get(type)?.({ data } as MessageEvent<string>);
  }
}

function idsOf(source: StubSource): string[] {
  const param = new URL(source.url, "http://test").searchParams.get("ids");
  return param === null || param === "" ? [] : param.split(",");
}

function tile(overrides: Partial<PendingTile> & { tempId: string }): PendingTile {
  return {
    filename: `${overrides.tempId}.jpg`,
    phase: "verifying",
    ...overrides,
  };
}

function setup(tiles: PendingTile[]) {
  const onReady = vi.fn();
  const onFailed = vi.fn();
  const onTimeout = vi.fn();

  const view = renderHook(
    (props: { tiles: PendingTile[] }) =>
      useMediaEvents({ tiles: props.tiles, onReady, onFailed, onTimeout }),
    { initialProps: { tiles } }
  );

  return { ...view, onReady, onFailed, onTimeout };
}

beforeEach(() => {
  opened.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", StubSource);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a view that never uploads holds no connection", () => {
  setup([]);

  expect(opened).toHaveLength(0);
});

test("a tile with no uploadId is not waited on -- there is no record for the stream to name", () => {
  setup([tile({ tempId: "a" })]);

  expect(opened).toHaveLength(0);
});

test.each([["queued"], ["failed"]] as const)(
  "a %s tile is not waited on",
  (phase) => {
    setup([tile({ tempId: "a", uploadId: "u1", phase })]);

    expect(opened).toHaveLength(0);
  }
);

test("forty files use one connection, not forty", () => {
  setup(
    Array.from({ length: 40 }, (_, index) =>
      tile({ tempId: `t${index}`, uploadId: `u${index + 1}` })
    )
  );

  expect(opened).toHaveLength(1);
  expect(idsOf(opened[0])).toHaveLength(40);
});

// The bug this covers: every settle reopened the stream, so three files opened
// four connections.
test("an id settling does not reopen the stream", () => {
  const tiles = [1, 2, 3].map((id) => tile({ tempId: `t${id}`, uploadId: `u${id}` }));
  const { rerender } = setup(tiles);

  expect(opened).toHaveLength(1);

  rerender({ tiles: tiles.slice(1) });
  rerender({ tiles: tiles.slice(2) });

  expect(opened).toHaveLength(1);
  expect(opened[0].closed).toBe(0);
});

test("a genuinely new id closes the old stream and opens one carrying every id it still serves", () => {
  const first = tile({ tempId: "a", uploadId: "u1" });
  const { rerender } = setup([first]);

  rerender({ tiles: [first, tile({ tempId: "b", uploadId: "u2" })] });

  expect(opened).toHaveLength(2);
  expect(opened[0].closed).toBe(1);
  expect(idsOf(opened[1])).toEqual(["u1", "u2"]);
});

test("the ids are sorted, so the same set is the same key however the tiles arrive", () => {
  setup([
    tile({ tempId: "c", uploadId: "u30" }),
    tile({ tempId: "a", uploadId: "u10" }),
    tile({ tempId: "b", uploadId: "u20" }),
  ]);

  expect(idsOf(opened[0])).toEqual(["u10", "u20", "u30"]);
});

test("a ready frame hands the item to the current callback, not the one from the render that opened the stream", () => {
  const first = vi.fn();
  const second = vi.fn();
  const tiles = [tile({ tempId: "a", uploadId: "u1" })];

  const { rerender } = renderHook(
    (props: { onReady: (uploadId: string, item: unknown) => void }) =>
      useMediaEvents({
        tiles,
        onReady: props.onReady as never,
        onFailed: vi.fn(),
        onTimeout: vi.fn(),
      }),
    { initialProps: { onReady: first } }
  );

  rerender({ onReady: second });

  act(() => {
    opened[0].emit("ready", JSON.stringify({ uploadId: "u1", item: { id: 1 } }));
  });

  expect(second).toHaveBeenCalledWith("u1", { id: 1 });
  expect(first).not.toHaveBeenCalled();
  expect(opened).toHaveLength(1);
});

test("an unreadable frame is swallowed rather than tearing the stream down", () => {
  const { onReady } = setup([tile({ tempId: "a", uploadId: "u1" })]);

  act(() => {
    expect(() => opened[0].emit("ready", "{")).not.toThrow();
  });

  expect(onReady).not.toHaveBeenCalled();

  act(() => {
    opened[0].emit("ready", JSON.stringify({ uploadId: "u1", item: { id: 1 } }));
  });

  expect(onReady).toHaveBeenCalledWith("u1", { id: 1 });
});

test("a failed frame reports its reason", () => {
  const { onFailed } = setup([tile({ tempId: "a", uploadId: "u1" })]);

  act(() => {
    opened[0].emit("failed", JSON.stringify({ uploadId: "u1", reason: "too big" }));
  });

  expect(onFailed).toHaveBeenCalledWith("u1", "too big");
});

test("each tile gets its own deadline -- a batch's last file does not inherit the first one's", () => {
  const first = tile({ tempId: "a", uploadId: "u1" });
  const { rerender, onTimeout } = setup([first]);

  act(() => void vi.advanceTimersByTime(60_000));
  rerender({ tiles: [first, tile({ tempId: "b", uploadId: "u2" })] });

  act(() => void vi.advanceTimersByTime(60_000));

  expect(onTimeout).toHaveBeenCalledWith("a");
  expect(onTimeout).not.toHaveBeenCalledWith("b");

  act(() => void vi.advanceTimersByTime(60_000));
  expect(onTimeout).toHaveBeenCalledWith("b");
});

test("a tile that settles has its timer cleared rather than firing later", () => {
  const tiles = [tile({ tempId: "a", uploadId: "u1" })];
  const { rerender, onTimeout } = setup(tiles);

  rerender({ tiles: [] });
  act(() => void vi.advanceTimersByTime(300_000));

  expect(onTimeout).not.toHaveBeenCalled();
});

test("unmounting closes the stream and clears every timer", () => {
  const { unmount, onTimeout } = setup([tile({ tempId: "a", uploadId: "u1" })]);

  unmount();

  expect(opened[0].closed).toBe(1);

  act(() => void vi.advanceTimersByTime(300_000));
  expect(onTimeout).not.toHaveBeenCalled();
});

test("nothing waiting closes the stream, since a view with no uploads holds none", () => {
  const { rerender } = setup([tile({ tempId: "a", uploadId: "u1" })]);

  rerender({ tiles: [] });

  expect(opened[0].closed).toBe(1);
  expect(opened).toHaveLength(1);
});
