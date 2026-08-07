// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Assistant } from "NextPress/page-builder/hooks/useAssistant";
import {
  ASSISTANT_CHOICE_COOKIE,
  parseAssistantChoice,
  type AssistantModels,
} from "NextPress/page-builder/assistant/assistantChoice";

const hook = vi.hoisted(() => ({ assistant: undefined as unknown as Assistant }));
vi.mock("NextPress/page-builder/hooks/useAssistant", () => ({ useAssistant: () => hook.assistant }));
vi.mock("NextPress/page-builder/assistantActions", () => ({ askAssistant: vi.fn() }));
const prepare = vi.hoisted(() => ({ prepareImage: vi.fn() }));
vi.mock("NextPress/page-builder/assistant/prepareImage", () => prepare);
vi.mock("NextPress/components/input-controls/components/FilePickerModal", () => ({ default: () => null }));
vi.mock("NextPress/components/input-controls/components/GalleryModal", () => ({ default: () => null }));

const { default: BuilderAssistant } = await import("NextPress/page-builder/components/BuilderAssistant");

const page = { pageType: "page" };
const builder = {} as never;

function stubAssistant(): Assistant {
  return {
    lines: [],
    running: false,
    exportChat: () => "",
    inputTokens: 0,
    outputTokens: 0,
    openNode: vi.fn(),
    acceptImage: vi.fn(),
    tryAgain: vi.fn(),
    discardImage: vi.fn(),
    canRetry: false,
    send: vi.fn(async () => {}),
    notify: vi.fn(),
    retry: vi.fn(async () => {}),
    stop: vi.fn(),
    clear: vi.fn(),
  };
}

function open() {
  render(<BuilderAssistant builder={builder} page={page} />);
  fireEvent.click(screen.getByLabelText("Open the assistant"));
  return screen.getByLabelText("Message");
}

const file = (name: string, type: string) => new File(["x"], name, { type });
const paste = (box: HTMLElement, files: File[], text = "") =>
  fireEvent.paste(box, { clipboardData: { files, getData: () => text } });

const savedChoice = () =>
  parseAssistantChoice(
    document.cookie
      .split("; ")
      .find((pair) => pair.startsWith(`${ASSISTANT_CHOICE_COOKIE}=`))
      ?.slice(ASSISTANT_CHOICE_COOKIE.length + 1)
  );

beforeEach(() => {
  hook.assistant = stubAssistant();
  prepare.prepareImage.mockImplementation(async (image: File) => `data:image/jpeg;base64,${image.name}`);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  document.cookie = `${ASSISTANT_CHOICE_COOKIE}=; path=/; max-age=0`;
});

describe("pasting images into the message box", () => {
  test("an image on the clipboard shows as a thumbnail", async () => {
    const box = open();

    paste(box, [file("a", "image/png")]);

    expect(await screen.findByAltText("Attached image 1")).toHaveProperty("src", "data:image/jpeg;base64,a");
  });

  test("a text paste is left to the browser", () => {
    const box = open();

    const notPrevented = fireEvent.paste(box, { clipboardData: { files: [], getData: () => "hello" } });

    expect(notPrevented).toBe(true);
    expect(prepare.prepareImage).not.toHaveBeenCalled();
  });

  test("the × button removes an image", async () => {
    const box = open();
    paste(box, [file("a", "image/png"), file("b", "image/png")]);
    await screen.findByAltText("Attached image 2");

    fireEvent.click(screen.getAllByLabelText("Remove image")[0]);

    expect(screen.queryByAltText("Attached image 2")).toBeNull();
    expect(screen.getByAltText("Attached image 1")).toHaveProperty("src", "data:image/jpeg;base64,b");
  });

  test("a fifth image is refused with a message, and the first four stay", async () => {
    const box = open();
    paste(box, ["a", "b", "c", "d", "e"].map((name) => file(name, "image/png")));

    await waitFor(() =>
      expect(hook.assistant.notify).toHaveBeenCalledWith("A message holds a maximum of 4 images.")
    );
    expect(screen.getAllByLabelText("Remove image")).toHaveLength(4);
  });

  test("an SVG is refused with a message", async () => {
    const box = open();

    paste(box, [file("logo.svg", "image/svg+xml")]);

    await waitFor(() => expect(hook.assistant.notify).toHaveBeenCalledWith("logo.svg is not a raster image."));
    expect(screen.queryByLabelText("Remove image")).toBeNull();
  });

  test("an image that cannot be read gives the reason as a message", async () => {
    prepare.prepareImage.mockRejectedValue(new Error("broken.png could not be read."));
    const box = open();

    paste(box, [file("broken.png", "image/png")]);

    await waitFor(() => expect(hook.assistant.notify).toHaveBeenCalledWith("broken.png could not be read."));
  });
});

describe("the attach button", () => {
  test("picks files that attach like a paste", async () => {
    open();

    fireEvent.change(screen.getByLabelText("Attach images"), { target: { files: [file("a", "image/webp")] } });

    expect(await screen.findByAltText("Attached image 1")).toBeTruthy();
  });
});

describe("sending", () => {
  test("sends the text with the images, then empties the box and the thumbnails", async () => {
    const box = open();
    paste(box, [file("a", "image/png")]);
    await screen.findByAltText("Attached image 1");
    fireEvent.change(box, { target: { value: "build this" } });

    fireEvent.click(screen.getByLabelText("Send"));

    expect(hook.assistant.send).toHaveBeenCalledWith("build this", ["data:image/jpeg;base64,a"]);
    expect(screen.queryByAltText("Attached image 1")).toBeNull();
  });

  test("sends images with no text", async () => {
    const box = open();
    paste(box, [file("a", "image/png")]);
    await screen.findByAltText("Attached image 1");

    fireEvent.click(screen.getByLabelText("Send"));

    expect(hook.assistant.send).toHaveBeenCalledWith("", ["data:image/jpeg;base64,a"]);
  });

  test("waits while an image is still being prepared", async () => {
    let finish: (image: string) => void = () => {};
    prepare.prepareImage.mockImplementation(() => new Promise<string>((resolve) => (finish = resolve)));
    const box = open();
    paste(box, [file("a", "image/png")]);
    await waitFor(() => expect(screen.getByLabelText("Send")).toHaveProperty("disabled", true));

    finish("data:image/jpeg;base64,a");

    await waitFor(() => expect(screen.getByLabelText("Send")).toHaveProperty("disabled", false));
  });

  test("Clear also removes the images that are not sent yet", async () => {
    const box = open();
    paste(box, [file("a", "image/png")]);
    await screen.findByAltText("Attached image 1");

    fireEvent.click(screen.getByLabelText("Assistant menu"));
    fireEvent.click(screen.getByText("Clear chat"));

    expect(hook.assistant.clear).toHaveBeenCalled();
    expect(screen.queryByAltText("Attached image 1")).toBeNull();
  });

  test("does not send with no text and no image", () => {
    open();

    expect(screen.getByLabelText("Send")).toHaveProperty("disabled", true);
  });
});

describe("images in the chat", () => {
  test("a user line shows a thumbnail for each of its images", () => {
    hook.assistant.lines = [{ id: 0, kind: "user", text: "build this", images: ["data:image/jpeg;base64,z"] }];
    open();

    expect(screen.getByAltText("Sent image 1")).toHaveProperty("src", "data:image/jpeg;base64,z");
  });

  test("a click on a capture thumbnail opens the image full size, and a click on that closes it", () => {
    hook.assistant.lines = [{ id: 0, kind: "applied", text: "Captured n3", images: ["data:image/jpeg;base64,c"] }];
    open();

    fireEvent.click(screen.getByAltText("Capture image 1"));

    const full = screen.getByAltText("Full size image");
    expect(full).toHaveProperty("src", "data:image/jpeg;base64,c");
    fireEvent.click(full);
    expect(screen.queryByAltText("Full size image")).toBeNull();
  });
});

describe("a question of the assistant", () => {
  const asked = () => {
    const answer = vi.fn();
    hook.assistant.running = true;
    hook.assistant.authorQuestion = { question: "How?", options: ["Generate an image", "Build it with HTML"], answer };
    return answer;
  };

  test("a click on an option answers with it", () => {
    const answer = asked();
    open();

    fireEvent.click(screen.getByText("Build it with HTML"));

    expect(answer).toHaveBeenCalledWith("Build it with HTML");
  });

  test("a typed text answers it, and is not sent as a new message", () => {
    const answer = asked();
    const box = open();
    fireEvent.change(box, { target: { value: "Use a photo" } });

    fireEvent.click(screen.getByLabelText("Send"));

    expect(answer).toHaveBeenCalledWith("Use a photo");
    expect(hook.assistant.send).not.toHaveBeenCalled();
    expect(box).toHaveProperty("value", "");
  });

  test("Stop stays available while the assistant waits", () => {
    asked();
    open();

    fireEvent.click(screen.getByText("Stop"));

    expect(hook.assistant.stop).toHaveBeenCalled();
  });
});

describe("the check of the result", () => {
  const checked = () => {
    const check = { question: "Does it match?", satisfied: vi.fn(), notSatisfied: vi.fn() };
    hook.assistant.running = true;
    hook.assistant.resultCheck = check;
    return check;
  };

  test("Yes tells the assistant that the author is satisfied", () => {
    const check = checked();
    open();

    fireEvent.click(screen.getByText("Yes"));

    expect(check.satisfied).toHaveBeenCalled();
  });

  test("No sends the typed text as the reason", () => {
    const check = checked();
    const box = open();
    fireEvent.change(box, { target: { value: "The title is too small" } });

    fireEvent.click(screen.getByText("No"));

    expect(check.notSatisfied).toHaveBeenCalledWith("The title is too small");
    expect(box).toHaveProperty("value", "");
  });

  test("a typed text with Send is a No with that reason", () => {
    const check = checked();
    const box = open();
    fireEvent.change(box, { target: { value: "The gap is wrong" } });

    fireEvent.click(screen.getByLabelText("Send"));

    expect(check.notSatisfied).toHaveBeenCalledWith("The gap is wrong");
    expect(hook.assistant.send).not.toHaveBeenCalled();
  });
});

describe("the message box", () => {
  test("is a box for several lines", () => {
    const box = open();

    expect(box.tagName).toBe("TEXTAREA");
  });

  test("Enter sends the message", () => {
    const box = open();
    fireEvent.change(box, { target: { value: "build this" } });

    fireEvent.keyDown(box, { key: "Enter" });

    expect(hook.assistant.send).toHaveBeenCalledWith("build this", []);
    expect(box).toHaveProperty("value", "");
  });

  test("Shift+Enter does not send, and the box keeps the text for a new line", () => {
    const box = open();
    fireEvent.change(box, { target: { value: "build this" } });

    const notPrevented = fireEvent.keyDown(box, { key: "Enter", shiftKey: true });

    expect(notPrevented).toBe(true);
    expect(hook.assistant.send).not.toHaveBeenCalled();
  });

  test("Enter during a composition does not send", () => {
    const box = open();
    fireEvent.change(box, { target: { value: "build this" } });

    fireEvent.keyDown(box, { key: "Enter", isComposing: true });

    expect(hook.assistant.send).not.toHaveBeenCalled();
  });
});

describe("the token counters", () => {
  test("show the size of the context and the tokens read and written so far", () => {
    hook.assistant.contextTokens = 1200;
    hook.assistant.inputTokens = 34567;
    hook.assistant.outputTokens = 890;

    open();

    expect(screen.getByText("1,200 ctx")).toBeTruthy();
    expect(screen.getByText("34,567 in · 890 out")).toBeTruthy();
  });

  test("show nothing before the first reply", () => {
    open();

    expect(screen.queryByText(/out$/)).toBeNull();
    expect(screen.queryByText(/ctx$/)).toBeNull();
  });
});

describe("the menu", () => {
  const menu = () => fireEvent.click(screen.getByLabelText("Assistant menu"));

  test("the gear shows with no model settings, and opens Copy chat and Clear chat", () => {
    render(<BuilderAssistant builder={builder} page={page} models={{ models: ["fast"], model: "fast", efforts: [] }} />);
    fireEvent.click(screen.getByLabelText("Open the assistant"));

    menu();

    expect(screen.getByText("Copy chat")).toBeTruthy();
    expect(screen.getByText("Clear chat")).toBeTruthy();
    expect(screen.queryByText("Model and effort")).toBeNull();
  });

  test("Copy chat puts the export on the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    hook.assistant.exportChat = () => "## User\nhello";
    open();
    menu();

    fireEvent.click(screen.getByText("Copy chat"));

    expect(writeText).toHaveBeenCalledWith("## User\nhello");
    expect(await screen.findByText("Copied")).toBeTruthy();
  });

  test("Clear chat clears the chat and closes the menu", () => {
    open();
    menu();

    fireEvent.click(screen.getByText("Clear chat"));

    expect(hook.assistant.clear).toHaveBeenCalled();
    expect(screen.queryByText("Copy chat")).toBeNull();
  });

  test("a second click on the gear and a click outside close the menu", () => {
    open();

    menu();
    menu();
    expect(screen.queryByText("Copy chat")).toBeNull();

    menu();
    fireEvent.mouseDown(screen.getByLabelText("Message"));
    expect(screen.queryByText("Copy chat")).toBeNull();
  });
});

describe("the chat settings", () => {
  const twoModels = { models: ["fast", "smart"], model: "fast", efforts: [] };

  function openWith(models: AssistantModels) {
    render(<BuilderAssistant builder={builder} page={page} models={models} />);
    fireEvent.click(screen.getByLabelText("Open the assistant"));
  }

  const settings = () => {
    fireEvent.click(screen.getByLabelText("Assistant menu"));
    fireEvent.click(screen.getByText("Model and effort"));
  };

  test("Model and effort opens the settings with the model in use, and closes the menu", () => {
    openWith(twoModels);

    settings();

    expect(screen.getByLabelText("Model")).toHaveProperty("value", "fast");
    expect(screen.queryByText("Copy chat")).toBeNull();
  });

  test("a change of the model saves it at once", () => {
    openWith(twoModels);
    settings();

    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "smart" } });

    expect(savedChoice()).toEqual({ model: "smart" });
    expect(screen.getByLabelText("Model")).toHaveProperty("value", "smart");
  });

  test("Back and a click on the gear close the settings", () => {
    openWith(twoModels);

    settings();
    fireEvent.click(screen.getByText("Back"));
    expect(screen.queryByLabelText("Model")).toBeNull();

    settings();
    fireEvent.click(screen.getByLabelText("Assistant menu"));
    expect(screen.queryByLabelText("Model")).toBeNull();
    expect(screen.queryByText("Copy chat")).toBeNull();
  });

  test("the conversation and the draft stay after a change", () => {
    hook.assistant.lines = [{ id: 0, kind: "user", text: "build a hero" }];
    openWith(twoModels);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "and a footer" } });

    settings();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "smart" } });
    fireEvent.click(screen.getByText("Back"));

    expect(screen.getByText("build a hero")).toBeTruthy();
    expect(screen.getByLabelText("Message")).toHaveProperty("value", "and a footer");
    expect(hook.assistant.clear).not.toHaveBeenCalled();
  });
});

describe("the effort in the chat settings", () => {
  const withEfforts: AssistantModels = { models: ["fast"], model: "fast", efforts: ["low", "high"], effort: "low" };

  function openSettings(models: AssistantModels) {
    render(<BuilderAssistant builder={builder} page={page} models={models} />);
    fireEvent.click(screen.getByLabelText("Open the assistant"));
    fireEvent.click(screen.getByLabelText("Assistant menu"));
    fireEvent.click(screen.getByText("Model and effort"));
  }

  test("an effort list shows the settings even with one model, and the effort in use", () => {
    openSettings(withEfforts);

    expect(screen.getByLabelText("Effort")).toHaveProperty("value", "low");
  });

  test("the Effort dropdown has a Default entry before the efforts of the list", () => {
    openSettings(withEfforts);

    const entries = [...(screen.getByLabelText("Effort") as HTMLSelectElement).options].map((option) => option.text);
    expect(entries).toEqual(["Default", "low", "high"]);
  });

  test("a change of the effort saves it with the chosen model", () => {
    openSettings({ ...withEfforts, models: ["fast", "smart"] });
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "smart" } });

    fireEvent.change(screen.getByLabelText("Effort"), { target: { value: "high" } });

    expect(savedChoice()).toEqual({ model: "smart", effort: "high" });
  });

  test("the Default entry saves an empty effort", () => {
    openSettings(withEfforts);

    fireEvent.change(screen.getByLabelText("Effort"), { target: { value: "" } });

    expect(savedChoice()).toEqual({ model: "fast", effort: "" });
    expect(screen.getByLabelText("Effort")).toHaveProperty("value", "");
  });

  test("without an effort list, the settings show no Effort dropdown", () => {
    openSettings({ ...withEfforts, models: ["fast", "smart"], efforts: [], effort: undefined });

    expect(screen.queryByLabelText("Effort")).toBeNull();
  });
});
