// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

// The queue is what lets someone keep adding files while earlier ones are still
// going up, so what is asserted here is that appending never interrupts a run
// and that a tile can only be cancelled while nothing has been signed for it.
const uploadFile = vi.hoisted(() => vi.fn());

vi.mock("NextPress/cpanel-components/media/upload", () => ({ uploadFile }));

const { useMediaUploadQueue } = await import(
  "NextPress/cpanel-components/media/useMediaUploadQueue"
);

const requestUpload = vi.fn();

function file(name: string): File {
  return new File(["x"], name, { type: "image/jpeg" });
}

// Resolves when the caller decides, so a test can hold an upload open and act
// while it is in flight.
function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

beforeEach(() => {
  vi.clearAllMocks();
  uploadFile.mockResolvedValue(undefined);
});

test("files are uploaded in the order they were added", async () => {
  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg"), file("b.jpg"), file("c.jpg")]);
  });

  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));

  expect(uploadFile.mock.calls.map((call) => (call[0] as File).name)).toEqual([
    "a.jpg",
    "b.jpg",
    "c.jpg",
  ]);
});

// The memory guard: decoding several large images at once is what exhausts the
// tab, so only one upload may be in flight however many are queued.
test("only one upload runs at a time", async () => {
  const first = deferred();
  uploadFile.mockImplementationOnce(() => first.promise);

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg"), file("b.jpg")]);
  });

  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));

  // The second must not have started while the first is still open.
  expect(uploadFile).toHaveBeenCalledTimes(1);

  await act(async () => {
    first.release();
  });

  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
});

// The whole point of the change: a second batch does not wait for the first to
// finish before being accepted.
test("files added mid-upload join the running queue", async () => {
  const first = deferred();
  uploadFile.mockImplementationOnce(() => first.promise);

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });
  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));

  act(() => {
    result.current.enqueue([file("b.jpg")]);
  });

  // Accepted immediately, as a tile, without waiting for the first to settle.
  expect(result.current.tiles).toHaveLength(2);

  await act(async () => {
    first.release();
  });

  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
});

test("a tile is shown for every file the moment it is added", () => {
  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg"), file("b.jpg")]);
  });

  expect(result.current.tiles.map((tile) => tile.filename)).toEqual([
    "a.jpg",
    "b.jpg",
  ]);
});

test("enqueueing nothing does nothing", () => {
  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([]);
  });

  expect(result.current.tiles).toHaveLength(0);
  expect(uploadFile).not.toHaveBeenCalled();
});

// Cancelling is only honest before requestUpload has run: past that the record
// exists and the objects may already be in the bucket.
test("a queued file is cancelled without ever being uploaded", async () => {
  const first = deferred();
  // The real uploadFile reports as it goes; the running tile must leave
  // `queued` or the one still waiting cannot be told apart from it.
  uploadFile.mockImplementationOnce(
    (
      _file: File,
      _request: unknown,
      report: (phase: string, uploadId?: string) => void
    ) => {
      report("uploading", "u1");
      return first.promise;
    }
  );

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg"), file("b.jpg")]);
  });
  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));

  const queued = result.current.tiles.filter((tile) => tile.phase === "queued");
  expect(queued).toHaveLength(1);

  act(() => {
    result.current.cancel(queued[0].tempId);
  });

  await act(async () => {
    first.release();
  });

  // The first ran; the cancelled one never did.
  await waitFor(() => expect(result.current.tiles).toHaveLength(1));
  expect(uploadFile).toHaveBeenCalledTimes(1);
});

// Cancelling what is already in flight would remove the tile while the upload
// carried on, leaving a record nobody is watching.
test("a running upload cannot be cancelled", async () => {
  const first = deferred();
  uploadFile.mockImplementationOnce(
    (
      _file: File,
      _request: unknown,
      report: (phase: string, uploadId?: string) => void
    ) => {
      report("uploading", "u1");
      return first.promise;
    }
  );

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });
  await waitFor(() =>
    expect(result.current.tiles[0].phase).toBe("uploading")
  );

  act(() => {
    result.current.cancel(result.current.tiles[0].tempId);
  });

  expect(result.current.tiles).toHaveLength(1);

  await act(async () => {
    first.release();
  });
});

test("a failed upload leaves a tile carrying its reason", async () => {
  uploadFile.mockRejectedValue(new Error("Too big."));

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });

  await waitFor(() =>
    expect(result.current.tiles[0]).toMatchObject({
      phase: "failed",
      error: "Too big.",
    })
  );
});

// One file failing must not strand the rest of the queue.
test("the queue continues past a failure", async () => {
  uploadFile.mockRejectedValueOnce(new Error("Too big."));

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg"), file("b.jpg")]);
  });

  await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
});

// What the stream calls once an item is ready: the tile has become a real item and
// stops being a tile.
test("a settled upload stops being a tile", async () => {
  uploadFile.mockImplementation(
    async (
      _file: File,
      _request: unknown,
      report: (phase: string, uploadId?: string) => void
    ) => {
      report("verifying", "u42");
    }
  );

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });
  await waitFor(() => expect(result.current.tiles[0].uploadId).toBe("u42"));

  act(() => {
    result.current.settle("u42");
  });

  expect(result.current.tiles).toHaveLength(0);
});

// The stream's failure path, as opposed to the upload's own.
test("a verdict of failed marks the tile", async () => {
  uploadFile.mockImplementation(
    async (
      _file: File,
      _request: unknown,
      report: (phase: string, uploadId?: string) => void
    ) => {
      report("verifying", "u7");
    }
  );

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });
  await waitFor(() => expect(result.current.tiles[0].uploadId).toBe("u7"));

  act(() => {
    result.current.fail("u7", "Upload failed verification.");
  });

  expect(result.current.tiles[0]).toMatchObject({
    phase: "failed",
    error: "Upload failed verification.",
  });
});

test("a dismissed tile is gone", async () => {
  uploadFile.mockRejectedValue(new Error("Too big."));

  const { result } = renderHook(() => useMediaUploadQueue(requestUpload));

  act(() => {
    result.current.enqueue([file("a.jpg")]);
  });
  await waitFor(() => expect(result.current.tiles[0].phase).toBe("failed"));

  act(() => {
    result.current.dismiss(result.current.tiles[0].tempId);
  });

  expect(result.current.tiles).toHaveLength(0);
});
