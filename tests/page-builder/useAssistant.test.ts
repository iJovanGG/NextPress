// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { builderComponents } from "NextPress/page-builder/registry/builderComponents";
import { useAssistant } from "NextPress/page-builder/hooks/useAssistant";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import type {
  AssistantContext,
  AssistantMessage,
  AssistantReply,
  AssistantToolCall,
} from "NextPress/page-builder/assistant/types";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { newNode, type CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";

const loadSettingOptions = vi.hoisted(() => vi.fn());
vi.mock("NextPress/page-builder/actions", () => ({ loadSettingOptions }));

const mediaActions = vi.hoisted(() => ({ pickMedia: vi.fn(), pickManyMedia: vi.fn() }));
vi.mock("NextPress/media/actions", () => mediaActions);
const imageServer = vi.hoisted(() => ({ generateImage: vi.fn() }));
vi.mock("NextPress/page-builder/assistantActions", () => imageServer);
const imageUpload = vi.hoisted(() => ({ uploadImage: vi.fn() }));
vi.mock("NextPress/page-builder/assistant/imageUpload", () => imageUpload);
const stylesheetServer = vi.hoisted(() => ({ getOriginalStylesheets: vi.fn() }));
vi.mock("NextPress/page-builder/builder-stylesheets/canvasActions", () => stylesheetServer);
const canvasCapture = vi.hoisted(() => ({ captureImages: vi.fn() }));
vi.mock("NextPress/page-builder/assistant/capture", () => canvasCapture);

// The hook awaits the model between renders, so these tests wait for them
// instead of wrapping each send in act.
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
});

beforeEach(() => {
  loadSettingOptions.mockResolvedValue([]);
});

const CONTAINER = coreElementId("container");

function element(id: string, overrides: Partial<SerializedPageElement> = {}): SerializedPageElement {
  return { id, label: id, settings: [], styleSettings: styleFields(), ...overrides } as SerializedPageElement;
}

const ELEMENTS = [
  element(CONTAINER, { label: "Container", hasChildren: true }),
  element("text", { label: "Text", childrenType: "nothing" }),
  element("solo", { label: "Solo", maxChildren: 1 }),
  element("plain", { label: "Plain" }),
  element("leaf", { label: "Leaf", hasChildren: false }),
];

const page = { pageType: "page" };

type Script = (AssistantReply | (() => Promise<AssistantReply> | AssistantReply))[];
type Request = [typeof page, AssistantMessage[], AssistantContext];

function setup(script: Script = [], seed: CanvasNode[] = [], elements = ELEMENTS, blocked: string[] = []) {
  const ask = vi.fn(async (...[,]: Request) => {
    const next = script.shift();
    if (next === undefined) return { kind: "text", text: "(none)" } as AssistantReply;
    return typeof next === "function" ? next() : next;
  });
  // The simulated context of the builder. A test changes it and renders again.
  const simulated = { context: "anonymous" };
  const hook = renderHook(() => {
    const builder = useBuilderManager(elements, blocked);
    return { builder, assistant: useAssistant(builder, ask, page, simulated.context) };
  });
  if (seed.length > 0) act(() => hook.result.current.builder.replaceTree(seed));
  const changeContext = (context: string) => {
    simulated.context = context;
    hook.rerender();
  };
  return { ...hook, ask, changeContext };
}

type Hook = ReturnType<typeof setup>["result"];

let callCount = 0;
function call(name: string, args: Record<string, unknown>): AssistantToolCall {
  return { id: `c${callCount++}`, name, arguments: args };
}
const tools = (...calls: AssistantToolCall[]): AssistantReply => ({ kind: "tools", calls });
const text = (value: string): AssistantReply => ({ kind: "text", text: value });
const add = (elementId: string, parent: string | null, placement: Record<string, unknown> = {}) =>
  call("add_element", { elementId, parent, ...placement });
const move = (node: string, parent: string | null, placement: Record<string, unknown> = {}) =>
  call("move_element", { node, parent, ...placement });
const remove = (node: string) => call("remove_element", { node });
const duplicate = (node: string) => call("duplicate_element", { node });
const describing = (elementId: string) => call("describe_element", { elementId });

const summary = (lines: { kind: string; text: string }[]) => lines.map((line) => [line.kind, line.text]);

// The request line and the running state appear in one render, so the run has
// started once the line shows.
async function run(result: Hook, request = "go", images?: string[]) {
  const before = result.current.assistant.lines.length;
  void result.current.assistant.send(request, images);
  await waitFor(() => expect(result.current.assistant.lines.length).toBeGreaterThan(before));
  await waitFor(() => expect(result.current.assistant.running).toBe(false));
}

const shape = (nodes: CanvasNode[]): unknown[] =>
  nodes.map((node) => (node.children.length ? [node.elementId, shape(node.children)] : node.elementId));

// What the model got for a call, in the request of the given call number of ask.
function resultOf(ask: ReturnType<typeof setup>["ask"], callId: string, requestNumber = ask.mock.calls.length - 1) {
  const message = ask.mock.calls[requestNumber][1].find((m) => m.role === "tool" && m.toolCallId === callId);
  return message ? JSON.parse(message.content) : undefined;
}

describe("the hints after a change", () => {
  const HINTED = [
    element(CONTAINER, { label: "Container", hasChildren: true, agentCreateHint: "Set the direction." }),
    element("text", { label: "Text", childrenType: "nothing", agentCreateHint: "Write the text." }),
    element("plain", { label: "Plain" }),
  ];
  const layout = () =>
    call("add_element", { elementId: CONTAINER, parent: "root", children: [{ elementId: CONTAINER }, { elementId: "text" }] });
  const color = (node: string) => call("set_settings", { node, values: { backgroundColor: "#00f" } });

  test("an add call gets the create hint of each new element type, once", async () => {
    const make = layout();
    const { result, ask } = setup([tools(make), text("done")], [], HINTED);

    await run(result);

    expect(resultOf(ask, make.id).hints).toEqual(["Set the direction.", "Write the text."]);
  });

  test("a later call of the same round does not repeat a hint", async () => {
    const first = add(CONTAINER, "root");
    const second = layout();
    const { result, ask } = setup([tools(first, second), text("done")], [], HINTED);

    await run(result);

    expect(resultOf(ask, first.id).hints).toEqual(["Set the direction."]);
    expect(resultOf(ask, second.id).hints).toEqual(["Write the text."]);
  });

  test("the next round gives the hint again", async () => {
    const first = add(CONTAINER, "root");
    const second = add(CONTAINER, "root");
    const { result, ask } = setup([tools(first), tools(second), text("done")], [], HINTED);

    await run(result);

    expect(resultOf(ask, second.id).hints).toEqual(["Set the direction."]);
  });

  test("an element without a create hint gives no hints", async () => {
    const make = add("plain", "root");
    const { result, ask } = setup([tools(make), text("done")], [], HINTED);

    await run(result);

    expect(resultOf(ask, make.id)).not.toHaveProperty("hints");
  });

  test("only the last add call of a round tells the agent to set the settings", async () => {
    const first = add(CONTAINER, "root");
    const last = add(CONTAINER, "root");
    const { result, ask } = setup([tools(first, last), text("done")]);

    await run(result);

    expect(resultOf(ask, first.id).next).not.toContain("set_settings");
    expect(resultOf(ask, last.id).next).toContain("set_settings");
  });

  test("only the last set_settings call of a round tells the agent to check the result", async () => {
    const first = color("n1");
    const last = color("n2");
    const { result, ask } = setup([tools(first, last), text("done")], [newNode(CONTAINER), newNode(CONTAINER)]);

    await run(result);

    expect(resultOf(ask, first.id).next).not.toContain("get_settings");
    expect(resultOf(ask, last.id).next).toContain("get_settings");
  });

  test("the check hint names capture_canvas and the nodes that were set, then confirm_result", async () => {
    const first = color("n1");
    const second = color("n2");
    const { result, ask } = setup([tools(first, second), text("done")], [newNode(CONTAINER), newNode(CONTAINER)]);

    await run(result);

    expect(resultOf(ask, second.id).next).toContain('capture_canvas with nodes ["n1","n2"]');
    expect(resultOf(ask, second.id).next).toContain("confirm_result");
  });

  test("after a capture in the run, the check hint asks to fix all differences before the next capture", async () => {
    canvasCapture.captureImages.mockResolvedValue({ images: ["data:image/jpeg;base64,C"] });
    const before = color("n1");
    const after = color("n1");
    const { result, ask } = setup(
      [tools(before), tools(call("capture_canvas", { nodes: ["n1"] })), tools(after), text("done")],
      [newNode(CONTAINER)]
    );

    await run(result);

    expect(resultOf(ask, before.id).next).not.toContain("all the differences");
    expect(resultOf(ask, after.id).next).toContain("all the differences");
    expect(resultOf(ask, after.id).next).toContain('capture_canvas with nodes ["n1"]');
  });

  test("after an add in the run, the check hint names the outer node of the add", async () => {
    const make = layout();
    const set = color("n2");
    const { result, ask } = setup([tools(make), tools(set), text("done")], []);

    await run(result);

    expect(resultOf(ask, set.id).next).toContain('capture_canvas with nodes ["n1"]');
  });

  test("the check hint names only the outer nodes that are still on the page", async () => {
    const make = layout();
    const inner = add("text", "n2");
    const gone = add(CONTAINER, "root");
    const set = color("n4");
    const { result, ask } = setup(
      [tools(make), tools(inner), tools(gone), tools(remove("n5")), tools(set), text("done")],
      []
    );

    await run(result);

    expect(resultOf(ask, set.id).next).toContain('capture_canvas with nodes ["n1"]');
  });

  test("a problem still gives the hint for problems", async () => {
    const make = call("add_element", { elementId: CONTAINER, parent: "root", children: [{ elementId: "nothing:here" }] });
    const { result, ask } = setup([tools(make), text("done")]);

    await run(result);

    expect(resultOf(ask, make.id).next).toContain("partly successful");
  });
});

describe("the context size", () => {
  test("shows the prompt tokens of the last reply, and clear removes them", async () => {
    const { result } = setup([
      { kind: "tools", calls: [call("select_element", { node: "n1" })], promptTokens: 900 },
      { kind: "text", text: "Done.", promptTokens: 1200 },
    ]);
    expect(result.current.assistant.contextTokens).toBeUndefined();

    await run(result, "hi");
    expect(result.current.assistant.contextTokens).toBe(1200);

    act(() => result.current.assistant.clear());
    expect(result.current.assistant.contextTokens).toBeUndefined();
  });
});

describe("a change of the simulated context", () => {
  const NOTE = expect.stringContaining("simulated context changed");

  test("is told to the model before the next message, with a line in the chat", async () => {
    const { result, ask, changeContext } = setup([text("One."), text("Two.")]);
    await run(result, "first");

    changeContext("editor");
    await run(result, "second");

    expect(ask.mock.calls[1][1]).toEqual([
      { role: "user", content: "first" },
      { role: "assistant", content: "One." },
      { role: "user", content: NOTE },
      { role: "user", content: "second" },
    ]);
    expect(ask.mock.calls[1][1][2].content).toContain("may be invalid");
    expect(summary(result.current.assistant.lines)).toContainEqual(["applied", expect.stringContaining("context changed")]);
  });

  test("is not told when the context stays the same", async () => {
    const { result, ask } = setup([text("One."), text("Two.")]);

    await run(result, "first");
    await run(result, "second");

    expect(ask.mock.calls[1][1]).toHaveLength(3);
  });

  test("is not told before the first message of a chat, and again not after clear", async () => {
    const { result, ask, changeContext } = setup([text("One."), text("Two.")]);
    changeContext("editor");
    await run(result, "first");
    expect(ask.mock.calls[0][1]).toEqual([{ role: "user", content: "first" }]);

    changeContext("admin");
    act(() => result.current.assistant.clear());
    await run(result, "again");

    expect(ask.mock.calls[1][1]).toEqual([{ role: "user", content: "again" }]);
  });

  test("is told once for several changes", async () => {
    const { result, ask, changeContext } = setup([text("One."), text("Two.")]);
    await run(result, "first");

    changeContext("editor");
    changeContext("admin");
    await run(result, "second");

    expect(ask.mock.calls[1][1].filter((message) => message.role === "user" && message.content !== "first" && message.content !== "second")).toHaveLength(1);
  });

  test("is told between the rounds of a run", async () => {
    const holder: { change?: (context: string) => void } = {};
    const { result, ask, changeContext } = setup([
      () => {
        holder.change?.("editor");
        return tools(call("select_element", { node: "n9" }));
      },
      text("done"),
    ]);
    holder.change = changeContext;

    await run(result, "go");

    expect(ask.mock.calls[1][1].at(-1)).toEqual({ role: "user", content: NOTE });
  });
});

describe("changes of the tree by the author", () => {
  const NOTE = expect.stringContaining("The author changed the page by hand");
  const notes = (messages: AssistantMessage[]) =>
    messages.filter((message) => message.role === "user" && message.content.startsWith("The author changed"));

  test("are told to the model before the next message, with the alias, label and place of each node", async () => {
    const { result, ask } = setup([text("One."), text("Two.")], [newNode(CONTAINER)]);
    await run(result, "first");

    act(() => void result.current.builder.add(result.current.builder.tree[0].key, 0, "text"));
    await run(result, "second");

    expect(ask.mock.calls[1][1].slice(-2)).toEqual([
      { role: "user", content: NOTE },
      { role: "user", content: "second" },
    ]);
    expect(ask.mock.calls[1][1].at(-2)?.content).toContain("Added: n2 Text (in n1).");
  });

  test("name a removed node, and a node that went to another parent, without the nodes inside them", async () => {
    const seed = [newNode(CONTAINER, [newNode("plain", [newNode("text")]), newNode("text")]), newNode(CONTAINER)];
    const { result, ask } = setup([text("One."), text("Two.")], seed);
    await run(result, "first");

    const [first, second] = result.current.builder.tree;
    act(() => void result.current.builder.remove(first.children[0].key));
    act(() => void result.current.builder.move(first.children[1].key, second.key, 0));
    await run(result, "second");

    const note = notes(ask.mock.calls[1][1])[0]?.content;
    expect(note).toContain("Removed: n2 Plain.");
    expect(note).toContain("Moved: n4 Text (now in n5).");
    expect(note).not.toContain("n3");
  });

  test("name only the sibling that left its order", async () => {
    const seed = [newNode(CONTAINER, [newNode("text"), newNode("plain"), newNode("leaf")])];
    const { result, ask } = setup([text("One."), text("Two.")], seed);
    await run(result, "first");

    const outer = result.current.builder.tree[0];
    act(() => void result.current.builder.move(outer.children[2].key, outer.key, 0));
    await run(result, "second");

    const note = notes(ask.mock.calls[1][1])[0]?.content;
    expect(note).toContain("Moved: n4 Leaf (now in n1).");
    expect(note).not.toContain("n2");
    expect(note).not.toContain("n3");
  });

  test("are not told for the changes of the model itself", async () => {
    const { result, ask } = setup([tools(add(CONTAINER, "root")), text("One."), text("Two.")]);
    await run(result, "first");
    await run(result, "second");

    expect(notes(ask.mock.calls[2][1])).toEqual([]);
  });

  test("are told between the rounds of a run", async () => {
    const holder: { add?: () => void } = {};
    const { result, ask } = setup(
      [
        () => {
          holder.add?.();
          return tools(call("select_element", { node: "n1" }));
        },
        text("done"),
      ],
      [newNode(CONTAINER)]
    );
    holder.add = () => act(() => void result.current.builder.add(null, 1, "text"));

    await run(result, "go");

    expect(ask.mock.calls[1][1].at(-1)).toEqual({ role: "user", content: NOTE });
    expect(ask.mock.calls[1][1].at(-1)?.content).toContain("Added: n2 Text (in root).");
  });

  test("author_changes lists every change of the author in the chat, newest last", async () => {
    const read = call("author_changes", {});
    const { result, ask } = setup([text("One."), text("Two."), tools(read), text("done")], [newNode(CONTAINER)]);
    await run(result, "first");
    act(() => void result.current.builder.add(null, 1, "text"));
    await run(result, "second");

    act(() => void result.current.builder.remove(result.current.builder.tree[1].key));
    await run(result, "what did I change?");

    expect(resultOf(ask, read.id).result.changes).toEqual(["Added: n2 Text (in root).", "Removed: n2 Text."]);
  });

  test("author_changes says so when the author changed nothing", async () => {
    const read = call("author_changes", {});
    const { result, ask } = setup([tools(read), text("done")], [newNode(CONTAINER)]);

    await run(result, "go");

    expect(resultOf(ask, read.id)).toMatchObject({ ok: true, result: { changes: [], note: expect.stringContaining("did not change") } });
  });

  test("are not told before the first message, and again not after clear", async () => {
    const { result, ask } = setup([text("One."), text("Two.")], [newNode(CONTAINER)]);
    act(() => void result.current.builder.add(null, 1, "text"));
    await run(result, "first");
    expect(notes(ask.mock.calls[0][1])).toEqual([]);

    act(() => result.current.assistant.clear());
    act(() => void result.current.builder.add(null, 2, "text"));
    await run(result, "again");

    expect(notes(ask.mock.calls[1][1])).toEqual([]);
  });
});

describe("the tokens used so far", () => {
  test("add up the prompt and the completion tokens of every reply as separate sums, and clear resets them", async () => {
    const { result } = setup([
      { kind: "tools", calls: [call("select_element", { node: "n1" })], promptTokens: 900, completionTokens: 40 },
      { kind: "text", text: "Done.", promptTokens: 1200, completionTokens: 60 },
    ]);
    expect(result.current.assistant.inputTokens).toBe(0);
    expect(result.current.assistant.outputTokens).toBe(0);

    await run(result, "hi");
    expect(result.current.assistant.inputTokens).toBe(2100);
    expect(result.current.assistant.outputTokens).toBe(100);

    act(() => result.current.assistant.clear());
    expect(result.current.assistant.inputTokens).toBe(0);
    expect(result.current.assistant.outputTokens).toBe(0);
  });

  test("keep growing over several requests of the author", async () => {
    const { result } = setup([
      { kind: "text", text: "One.", promptTokens: 500, completionTokens: 10 },
      { kind: "text", text: "Two.", promptTokens: 700 },
    ]);

    await run(result, "first");
    await run(result, "second");

    expect(result.current.assistant.inputTokens).toBe(1200);
    expect(result.current.assistant.outputTokens).toBe(10);
  });
});

describe("a model that writes a broken call", () => {
  test("an element id with junk after it gets a hint with the id it starts with", async () => {
    const broken = add("core:container,parent:", "root");
    const { result, ask } = setup([tools(broken), text("done")]);

    await run(result);

    expect(resultOf(ask, broken.id).error).toContain("Did you mean core:container?");
  });

  test("the run ends after four failed calls in a row", async () => {
    const calls = [1, 2, 3, 4].map(() => add("core:nothing", "root"));
    const { result, ask } = setup(calls.map((one) => tools(one)));

    await run(result);

    expect(ask).toHaveBeenCalledTimes(4);
    expect(result.current.assistant.lines.at(-1)).toMatchObject({
      kind: "error",
      text: expect.stringContaining("failed 4 calls in a row"),
    });
  });

  test("a call that works resets the count", async () => {
    const bad = () => tools(add("core:nothing", "root"));
    const { result, ask } = setup([bad(), bad(), bad(), tools(add("core:container", "root")), bad(), bad(), text("done")]);

    await run(result);

    expect(ask).toHaveBeenCalledTimes(7);
  });
});

describe("links in the chat", () => {
  test("an applied line names the element without a number and links to its node", async () => {
    const { result } = setup([tools(add("core:container", "root")), text("done")]);

    await run(result);

    const line = result.current.assistant.lines.find((entry) => entry.kind === "applied");
    expect(line).toMatchObject({ text: "Added Container to the page", node: result.current.builder.tree[0].key });
  });

  test("openNode selects the node, and skips a node that is gone", async () => {
    const { result } = setup([tools(add("core:container", "root")), text("done")]);
    await run(result);
    const key = result.current.builder.tree[0].key;

    act(() => result.current.assistant.openNode({ node: key }));
    expect(result.current.builder.selectedKey).toBe(key);

    act(() => result.current.builder.select(""));
    act(() => result.current.assistant.openNode({ node: "gone" }));
    expect(result.current.builder.selectedKey).not.toBe("gone");
  });

  test("openNode shows the viewport of the change, and scrolls the node into view", async () => {
    const only = newNode(CONTAINER);
    mount(box(only));
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { result } = setup([], [only]);

    act(() => result.current.assistant.openNode({ node: only.key, viewport: "mobile" }));

    expect(result.current.builder.activeViewport).toBe("mobile");
    expect(result.current.builder.selectedKey).toBe(only.key);
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.contexts[0]).toBe(document.querySelector(`.${nodeClass(only.key)}`));
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
  });

  test("a Set line carries the viewport of a style key, and none for a content key", async () => {
    const styleSet = call("set_settings", { node: "n1", values: { backgroundColor: "#00f" }, viewport: "mobile" });
    const contentSet = call("set_settings", { node: "n1", values: { title: "Hi" }, viewport: "mobile" });
    const { result } = setup([tools(styleSet, contentSet), text("done")], [], CARD_ELEMENTS);
    act(() => result.current.builder.replaceTree([newNode(CARD)]));

    await run(result);

    const sets = result.current.assistant.lines.filter((entry) => entry.text.startsWith("Set "));
    expect(sets.map((entry) => entry.viewport)).toEqual(["mobile", undefined]);
  });

  test("a removed element has a line without a link", async () => {
    const { result } = setup([tools(add("core:container", "root")), tools(remove("n1")), text("done")]);

    await run(result);

    const removed = result.current.assistant.lines.find((entry) => entry.text === "Removed Container");
    expect(removed?.node).toBeUndefined();
  });
});

describe("the chat export", () => {
  test("lists the request, each tool call with its result, and the answer, and clear empties it", async () => {
    const { result } = setup([tools(add("core:container", "root")), text("Added it.")]);

    await run(result, "add a container");
    const exported = result.current.assistant.exportChat();

    expect(exported).toContain("## User\nadd a container");
    expect(exported).toContain("## Tool call add_element");
    expect(exported).toContain("## Tool result");
    expect(exported.indexOf("## Tool result")).toBeLessThan(exported.indexOf("## Assistant\nAdded it."));

    act(() => result.current.assistant.clear());
    expect(result.current.assistant.exportChat()).toBe("");
  });
});

describe("reference images", () => {
  const A = "data:image/jpeg;base64,AAAA";
  const B = "data:image/jpeg;base64,BBBB";

  test("go to the model with the message, and show as thumbnails in the user line", async () => {
    const { result, ask } = setup([text("Built.")]);

    await run(result, "build this", [A, B]);

    expect(ask.mock.calls[0][1]).toEqual([{ role: "user", content: "build this", images: [A, B] }]);
    expect(result.current.assistant.lines[0]).toMatchObject({ kind: "user", text: "build this", images: [A, B] });
  });

  test("can be sent with no text", async () => {
    const { result, ask } = setup([text("Built.")]);

    await run(result, "", [A]);

    expect(ask.mock.calls[0][1]).toEqual([{ role: "user", content: "", images: [A] }]);
  });

  test("are not sent when there is no text and no image", async () => {
    const { result, ask } = setup([text("x")]);

    await act(async () => result.current.assistant.send("  ", []));

    expect(ask).not.toHaveBeenCalled();
  });

  test("new images replace the older ones, which the model reads as removed", async () => {
    const { result, ask } = setup([text("One."), text("Two.")]);

    await run(result, "first", [A, A]);
    await run(result, "", [B]);

    expect(ask.mock.calls[1][1]).toEqual([
      { role: "user", content: "first\n[image removed]\n[image removed]" },
      { role: "assistant", content: "One." },
      { role: "user", content: "", images: [B] },
    ]);
  });

  test("an older message with images and no text becomes only the removed marker", async () => {
    const { result, ask } = setup([text("One."), text("Two.")]);

    await run(result, "", [A]);
    await run(result, "again", [B]);

    expect(ask.mock.calls[1][1][0]).toEqual({ role: "user", content: "[image removed]" });
  });

  test("stay for a follow-up that has only text", async () => {
    const { result, ask } = setup([text("One."), text("Two.")]);

    await run(result, "build this", [A]);
    await run(result, "make the header bigger");

    expect(ask.mock.calls[1][1]).toEqual([
      { role: "user", content: "build this", images: [A] },
      { role: "assistant", content: "One." },
      { role: "user", content: "make the header bigger" },
    ]);
  });

  test("keep their thumbnails in the chat after the model reads them as removed", async () => {
    const { result } = setup([text("One."), text("Two.")]);

    await run(result, "first", [A]);
    await run(result, "second", [B]);

    expect(result.current.assistant.lines.filter((line) => line.kind === "user").map((line) => line.images)).toEqual([
      [A],
      [B],
    ]);
  });

  test("are sent again by retry", async () => {
    const { result, ask } = setup([{ kind: "error", error: "down" }, text("Built.")]);

    await run(result, "build this", [A]);
    await act(async () => result.current.assistant.retry());
    await waitFor(() => expect(result.current.assistant.running).toBe(false));

    expect(ask.mock.calls[1][1]).toEqual([{ role: "user", content: "build this", images: [A] }]);
  });

  test("show as [image] in the chat export, and clear empties the chat", async () => {
    const { result } = setup([text("Built.")]);

    await run(result, "build this", [A, B]);

    expect(result.current.assistant.exportChat()).toContain("## User\nbuild this\n[image]\n[image]");

    act(() => result.current.assistant.clear());
    expect(result.current.assistant.exportChat()).toBe("");
    expect(result.current.assistant.lines).toEqual([]);
  });

  test("a notice shows as an error line", () => {
    const { result } = setup();

    act(() => result.current.assistant.notify("A message holds a maximum of 4 images."));

    expect(summary(result.current.assistant.lines)).toEqual([["error", "A message holds a maximum of 4 images."]]);
  });
});

describe("capture_canvas", () => {
  const USER = "data:image/jpeg;base64,UUUU";
  const C1 = "data:image/jpeg;base64,CCC1";
  const C2 = "data:image/jpeg;base64,CCC2";
  const capture = (args: Record<string, unknown> = { nodes: ["root"] }) => call("capture_canvas", args);

  beforeEach(() => {
    canvasCapture.captureImages.mockReset();
    canvasCapture.captureImages.mockResolvedValue({ images: [C1] });
  });

  test("gives the result as text, then the images in a user message", async () => {
    const only = newNode(CONTAINER);
    const grab = capture({ nodes: ["n1"] });
    const { result, ask } = setup([tools(grab), text("done")], [only]);

    await run(result);

    expect(canvasCapture.captureImages).toHaveBeenCalledWith([only.key], []);
    expect(resultOf(ask, grab.id)).toMatchObject({ ok: true });
    expect(ask.mock.calls[1][1].slice(-2)).toEqual([
      expect.objectContaining({ role: "tool", toolCallId: grab.id }),
      { role: "user", content: "Capture 1 of n1.", images: [C1], capture: true },
    ]);
  });

  test("root captures the whole page", async () => {
    const { result, ask } = setup([tools(capture()), text("done")]);

    await run(result);

    expect(canvasCapture.captureImages).toHaveBeenCalledWith(undefined, []);
    expect(ask.mock.calls[1][1].at(-1)).toEqual({ role: "user", content: "Capture 1 of the page.", images: [C1], capture: true });
  });

  test("without nodes it fails, and the reason names root", async () => {
    const grab = capture({});
    const { result, ask } = setup([tools(grab), text("done")]);

    await run(result);

    expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: expect.stringContaining('["root"]') });
    expect(canvasCapture.captureImages).not.toHaveBeenCalled();
  });

  test("root with other aliases fails", async () => {
    const grab = capture({ nodes: ["root", "n1"] });
    const { result, ask } = setup([tools(grab), text("done")], [newNode(CONTAINER)]);

    await run(result);

    expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: expect.stringContaining("root") });
    expect(canvasCapture.captureImages).not.toHaveBeenCalled();
  });

  test("the chat shows a line with the thumbnails", async () => {
    const only = newNode(CONTAINER);
    canvasCapture.captureImages.mockResolvedValue({ images: [C1, C2] });
    const { result } = setup([tools(capture({ nodes: ["n1"] })), text("done")], [only]);

    await run(result);

    expect(result.current.assistant.lines.find((line) => line.kind === "applied")).toMatchObject({
      text: "Captured n1",
      images: [C1, C2],
    });
  });

  test("a whole-page line says so", async () => {
    const { result } = setup([tools(capture()), text("done")]);

    await run(result);

    expect(result.current.assistant.lines.find((line) => line.kind === "applied")?.text).toBe("Captured the page");
  });

  test("the newest 3 captures keep their images, an older one is removed, and the thumbnails stay in the chat", async () => {
    const C3 = "data:image/jpeg;base64,CCC3";
    const C4 = "data:image/jpeg;base64,CCC4";
    for (const image of [C1, C2, C3, C4]) canvasCapture.captureImages.mockResolvedValueOnce({ images: [image] });
    const { result, ask } = setup([tools(capture()), tools(capture()), tools(capture()), tools(capture()), text("done")]);

    await run(result);

    expect(ask.mock.calls[4][1].filter((message) => message.role === "user")).toEqual([
      { role: "user", content: "go" },
      { role: "user", content: "Capture 1 of the page.\n[image removed]" },
      { role: "user", content: "Capture 2 of the page.", images: [C2], capture: true },
      { role: "user", content: "Capture 3 of the page.", images: [C3], capture: true },
      { role: "user", content: "Capture 4 of the page.", images: [C4], capture: true },
    ]);
    expect(result.current.assistant.lines.filter((line) => line.images).map((line) => line.images)).toEqual([
      [C1],
      [C2],
      [C3],
      [C4],
    ]);
  });

  test("the numbers go on in the next run, and start again after clear", async () => {
    const { result, ask } = setup([tools(capture()), text("one"), tools(capture()), text("two"), tools(capture()), text("three")]);

    await run(result);
    await run(result, "again");
    expect(ask.mock.calls[3][1].at(-1)).toMatchObject({ content: "Capture 2 of the page." });

    act(() => result.current.assistant.clear());
    await run(result, "new");
    expect(ask.mock.calls[5][1].at(-1)).toMatchObject({ content: "Capture 1 of the page." });
  });

  test("a capture does not remove the image of the author", async () => {
    const { result, ask } = setup([tools(capture()), text("done")]);

    await run(result, "build this", [USER]);

    expect(ask.mock.calls[1][1].filter((message) => message.role === "user")[0]).toEqual({
      role: "user",
      content: "build this",
      images: [USER],
    });
  });

  test("an image of the author does not remove a capture", async () => {
    const { result, ask } = setup([tools(capture()), text("one"), text("two")]);

    await run(result, "check");
    await run(result, "now this", [USER]);

    expect(ask.mock.calls[2][1].filter((message) => message.role === "user")).toEqual([
      { role: "user", content: "check" },
      { role: "user", content: "Capture 1 of the page.", images: [C1], capture: true },
      { role: "user", content: "now this", images: [USER] },
    ]);
  });

  test("two captures in one round both follow the results", async () => {
    canvasCapture.captureImages.mockResolvedValueOnce({ images: [C1] }).mockResolvedValueOnce({ images: [C2] });
    const first = capture();
    const second = capture();
    const { result, ask } = setup([tools(first, second), text("done")]);

    await run(result);

    expect(ask.mock.calls[1][1].slice(-4).map((message) => message.role)).toEqual(["tool", "tool", "user", "user"]);
  });

  describe("marks", () => {
    const RED = "#e11d48";
    const BLUE = "#2563eb";

    function tree() {
      const heading = newNode("text");
      const button = newNode("leaf");
      const outer = newNode(CONTAINER, [heading, button]);
      const aside = newNode(CONTAINER);
      return { heading, button, outer, aside };
    }

    test("outline only the nodes that are asked for, and the message names each color and node", async () => {
      const { heading, button, outer } = tree();
      const grab = capture({ nodes: ["n1"], marks: ["n2", "n3"] });
      const { result, ask } = setup([tools(grab), text("done")], [outer]);

      await run(result);

      expect(canvasCapture.captureImages).toHaveBeenCalledWith(
        [outer.key],
        [
          { key: heading.key, color: RED },
          { key: button.key, color: BLUE },
        ]
      );
      expect(ask.mock.calls[1][1].at(-1)).toEqual({
        role: "user",
        content: "Capture 1 of n1. Outlines: red = n2 Text, blue = n3 Leaf.",
        images: [C1],
        capture: true,
      });
    });

    test("work on the whole page", async () => {
      const { outer } = tree();
      const { result, ask } = setup([tools(capture({ nodes: ["root"], marks: ["n1"] })), text("done")], [outer]);

      await run(result);

      expect(canvasCapture.captureImages).toHaveBeenCalledWith(undefined, [{ key: outer.key, color: RED }]);
      expect(ask.mock.calls[1][1].at(-1)).toMatchObject({ content: "Capture 1 of the page. Outlines: red = n1 Container." });
    });

    test("can outline the captured node itself", async () => {
      const { outer } = tree();
      const { result } = setup([tools(capture({ nodes: ["n1"], marks: ["n1"] })), text("done")], [outer]);

      await run(result);

      expect(canvasCapture.captureImages).toHaveBeenCalledWith([outer.key], [{ key: outer.key, color: RED }]);
    });

    test("without marks, the capture is as before", async () => {
      const { outer } = tree();
      const { result, ask } = setup([tools(capture({ nodes: ["n1"], marks: [] })), text("done")], [outer]);

      await run(result);

      expect(canvasCapture.captureImages).toHaveBeenCalledWith([outer.key], []);
      expect(ask.mock.calls[1][1].at(-1)).toMatchObject({ content: "Capture 1 of n1." });
    });

    test.each([
      ["a value that is not a list", "n2", "marks"],
      ["more than 6 nodes", ["n2", "n2", "n2", "n2", "n2", "n2", "n2"], "marks"],
      ["an unknown alias", ["n9"], "n9"],
      ["root", ["root"], "root"],
      ["a node outside the captured nodes", ["n4"], "n4"],
    ])("%s fails with a reason, and nothing is captured", async (_name, marks, reason) => {
      const { outer, aside } = tree();
      const grab = capture({ nodes: ["n1"], marks });
      const { result, ask } = setup([tools(grab), text("done")], [outer, aside]);

      await run(result);

      expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: expect.stringContaining(reason) });
      expect(canvasCapture.captureImages).not.toHaveBeenCalled();
    });
  });

  test("an unknown alias fails and nothing is captured", async () => {
    const grab = capture({ nodes: ["n9"] });
    const { result, ask } = setup([tools(grab), text("done")]);

    await run(result);

    expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: expect.stringContaining("n9") });
    expect(canvasCapture.captureImages).not.toHaveBeenCalled();
    expect(ask.mock.calls[1][1].some((message) => message.role === "user" && message.capture)).toBe(false);
  });

  test.each([
    ["more than 4 aliases", ["n1", "n1", "n1", "n1", "n1"]],
    ["an empty list", []],
    ["a value that is not a list", "n1"],
  ])("%s fails with a reason", async (_name, nodes) => {
    const grab = capture({ nodes });
    const { result, ask } = setup([tools(grab), text("done")], [newNode(CONTAINER)]);

    await run(result);

    expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: expect.stringContaining("nodes") });
    expect(canvasCapture.captureImages).not.toHaveBeenCalled();
  });

  test("a page that is too long fails with the reason from the capture", async () => {
    canvasCapture.captureImages.mockResolvedValue({ error: "The page needs more than 4 images. Capture nodes instead." });
    const grab = capture();
    const { result, ask } = setup([tools(grab), text("done")]);

    await run(result);

    expect(resultOf(ask, grab.id)).toEqual({ ok: false, error: "The page needs more than 4 images. Capture nodes instead." });
    expect(ask.mock.calls[1][1].some((message) => message.role === "user" && message.capture)).toBe(false);
  });

  test("shows as [image] in the chat export", async () => {
    const { result } = setup([tools(capture()), text("done")]);

    await run(result);

    expect(result.current.assistant.exportChat()).toContain("## Capture\nCaptured the page\n[image]");
  });
});

describe("ask_author", () => {
  const OPTIONS = ["Generate an image", "Build it with HTML"];
  const askAuthor = (args: Record<string, unknown> = { question: "How do you want the graphic?", options: OPTIONS }) =>
    call("ask_author", args);

  test("shows the question with its options, and the answer goes to the model", async () => {
    const question = askAuthor();
    const { result, ask } = setup([tools(question), text("done")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.authorQuestion).toBeDefined());
    expect(result.current.assistant.authorQuestion).toMatchObject({ question: "How do you want the graphic?", options: OPTIONS });
    act(() => result.current.assistant.authorQuestion!.answer("Build it with HTML"));
    await done;

    expect(resultOf(ask, question.id)).toEqual({ ok: true, result: { answer: "Build it with HTML" } });
    expect(result.current.assistant.authorQuestion).toBeUndefined();
    expect(summary(result.current.assistant.lines)).toEqual([
      ["user", "go"],
      ["assistant", "How do you want the graphic?"],
      ["user", "Build it with HTML"],
      ["assistant", "done"],
    ]);
  });

  test("an open question has no options, and the typed answer goes to the model", async () => {
    const question = askAuthor({ question: "What should the heading say?" });
    const { result, ask } = setup([tools(question), text("done")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.authorQuestion).toBeDefined());
    expect(result.current.assistant.authorQuestion?.options).toEqual([]);
    act(() => result.current.assistant.authorQuestion!.answer("Fresh bread daily"));
    await done;

    expect(resultOf(ask, question.id)).toEqual({ ok: true, result: { answer: "Fresh bread daily" } });
  });

  test.each([
    ["no question", { options: OPTIONS }, "question"],
    ["one option", { question: "Which?", options: ["A"] }, "options"],
    ["five options", { question: "Which?", options: ["A", "B", "C", "D", "E"] }, "options"],
    ["an empty option", { question: "Which?", options: ["A", " "] }, "options"],
  ])("%s fails with a reason, and nothing is asked", async (_name, args, reason) => {
    const question = askAuthor(args);
    const { result, ask } = setup([tools(question), text("done")]);

    await run(result);

    expect(resultOf(ask, question.id)).toEqual({ ok: false, error: expect.stringContaining(reason) });
    expect(summary(result.current.assistant.lines)).not.toContainEqual(["assistant", "Which?"]);
  });

  test("Stop ends the question and the run", async () => {
    const { result, ask } = setup([tools(askAuthor()), text("never")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.authorQuestion).toBeDefined());
    act(() => result.current.assistant.stop());
    await done;

    expect(result.current.assistant.authorQuestion).toBeUndefined();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("confirm_result", () => {
  const C1 = "data:image/jpeg;base64,CCC1";
  const confirm = () => call("confirm_result", { question: "Does it match your image?" });

  beforeEach(() => {
    canvasCapture.captureImages.mockReset();
    canvasCapture.captureImages.mockResolvedValue({ images: [C1] });
  });

  const captureMessages = (messages: AssistantMessage[]) =>
    messages.filter((message) => message.role === "user" && message.content.startsWith("Capture"));

  test("Yes shows a label and ends the run with no request, and the next request carries the verdict", async () => {
    const check = confirm();
    const { result, ask } = setup([tools(call("capture_canvas", { nodes: ["root"] })), tools(check), text("next done")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.resultCheck).toBeDefined());
    expect(result.current.assistant.resultCheck?.question).toBe("Does it match your image?");
    act(() => result.current.assistant.resultCheck!.satisfied());
    await done;

    expect(ask).toHaveBeenCalledTimes(2);
    expect(summary(result.current.assistant.lines).slice(-2)).toEqual([
      ["assistant", "Does it match your image?"],
      ["note", "You are satisfied with the work done."],
    ]);
    expect(result.current.assistant.canRetry).toBe(false);

    await run(result, "Now make it blue");

    const messages = ask.mock.calls[2][1];
    expect(resultOf(ask, check.id)).toEqual({ ok: true, result: expect.stringContaining("The author is satisfied") });
    expect(messages.at(-1)).toEqual({ role: "user", content: "Now make it blue" });
    expect(messages.at(-2)).toMatchObject({ role: "tool", toolCallId: check.id });
    expect(captureMessages(messages)).toEqual([{ role: "user", content: "Capture 1 of the page.\n[image removed]" }]);
  });

  test("No keeps the captures, and the reason goes to the model", async () => {
    const check = confirm();
    const { result, ask } = setup([tools(call("capture_canvas", { nodes: ["root"] })), tools(check), text("done")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.resultCheck).toBeDefined());
    act(() => result.current.assistant.resultCheck!.notSatisfied("The title is too small"));
    await done;

    expect(resultOf(ask, check.id)).toEqual({ ok: true, result: expect.stringContaining("The title is too small") });
    expect(captureMessages(ask.mock.calls[2][1])).toEqual([
      { role: "user", content: "Capture 1 of the page.", images: [C1], capture: true },
    ]);
    expect(summary(result.current.assistant.lines).at(-2)).toEqual(["user", "No: The title is too small"]);
  });

  test("No without a reason asks the model to find out what is wrong", async () => {
    const check = confirm();
    const { result, ask } = setup([tools(check), text("done")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.resultCheck).toBeDefined());
    act(() => result.current.assistant.resultCheck!.notSatisfied(" "));
    await done;

    expect(resultOf(ask, check.id)).toEqual({ ok: true, result: expect.stringContaining("ask_author") });
    expect(summary(result.current.assistant.lines).at(-2)).toEqual(["user", "No"]);
  });

  test("without a question it fails", async () => {
    const check = call("confirm_result", {});
    const { result, ask } = setup([tools(check), text("done")]);

    await run(result);

    expect(resultOf(ask, check.id)).toEqual({ ok: false, error: expect.stringContaining("question") });
  });

  test("Stop ends the check and the run", async () => {
    const { result, ask } = setup([tools(confirm()), text("never")]);

    const done = run(result);
    await waitFor(() => expect(result.current.assistant.resultCheck).toBeDefined());
    act(() => result.current.assistant.stop());
    await done;

    expect(result.current.assistant.resultCheck).toBeUndefined();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("add_columns", () => {
  const choice = (key: string, values: string[]) => ({
    key,
    type: "select",
    label: key,
    options: values.map((value) => ({ value, label: value })),
  });
  const GAP = { key: "columnGap", type: "length", label: "Column Gap", cssVariable: "--gap", units: ["px", "%"], min: 0, max: 1000 };
  const withWrap = ELEMENTS.map((entry) =>
    entry.id === CONTAINER
      ? { ...entry, styleSettings: styleFields([choice("flexDirection", ["row", "column"]), choice("flexWrap", ["nowrap", "wrap"]), GAP] as never) }
      : entry
  );
  const columns = (widths: unknown, placement: Record<string, unknown> = { parent: "root" }) =>
    call("add_columns", { widths, ...placement });

  test("places a row of containers with the widths, and full width on mobile", async () => {
    const make = columns([25, 50, 25]);
    const { result, ask } = setup([tools(make), text("done")], [], withWrap);

    await run(result);

    const { builder } = result.current;
    expect(shape(builder.tree)).toEqual([[CONTAINER, [CONTAINER, CONTAINER, CONTAINER]]]);
    const [row] = builder.tree;
    // 25 + 50 + 25 fits, so the row keeps nowrap and the default gap: the columns shrink for it, as in the structure picker.
    expect(builder.resolvedStylesFor(row.key, "desktop").flexDirection).toBe("row");
    expect(builder.resolvedStylesFor(row.key, "desktop").flexWrap).toBeUndefined();
    expect(builder.resolvedStylesFor(row.key, "desktop").columnGap).toBeUndefined();
    expect(row.children.map((column) => builder.resolvedStylesFor(column.key, "desktop").width)).toEqual([
      { size: 25, unit: "%" },
      { size: 50, unit: "%" },
      { size: 25, unit: "%" },
    ]);
    expect(row.children.map((column) => builder.resolvedStylesFor(column.key, "mobile").width)).toEqual(
      Array(3).fill({ size: 100, unit: "%" })
    );
    expect(resultOf(ask, make.id)).toEqual({ ok: true, node: "n1", inserted: ["n1 " + CONTAINER, "  n2 " + CONTAINER, "  n3 " + CONTAINER, "  n4 " + CONTAINER], next: expect.any(String) });
  });

  test("widths that add up to more than 100 are placed in a row that wraps, with no column gap", async () => {
    const { result } = setup([tools(columns([60, 60, 60])), text("done")], [], withWrap);

    await run(result);

    const [row] = result.current.builder.tree;
    expect(row.children).toHaveLength(3);
    expect(result.current.builder.resolvedStylesFor(row.key, "desktop")).toMatchObject({
      flexWrap: "wrap",
      columnGap: { size: 0, unit: "px" },
    });
  });

  test("goes to the place that after names", async () => {
    const first = newNode(CONTAINER);
    const { result } = setup([tools(columns([50, 50], { after: "n1" })), text("done")], [first, newNode(CONTAINER)], withWrap);

    await run(result);

    expect(result.current.builder.tree.map((node) => node.children.length)).toEqual([0, 2, 0]);
  });

  test.each([
    ["no widths", undefined],
    ["a value that is not a list", 50],
    ["an empty list", []],
    ["more than 12 widths", Array(13).fill(5)],
    ["a width of 0", [0, 100]],
    ["a width over 100", [150]],
    ["a width that is not a number", ["half", 50]],
  ])("%s fails with a reason, and nothing is placed", async (_name, widths) => {
    const make = columns(widths);
    const { result, ask } = setup([tools(make), text("done")], [], withWrap);

    await run(result);

    expect(resultOf(ask, make.id)).toEqual({ ok: false, error: expect.stringContaining("widths") });
    expect(result.current.builder.tree).toEqual([]);
  });

  test("an unknown parent fails", async () => {
    const make = columns([50, 50], { parent: "n9" });
    const { result, ask } = setup([tools(make), text("done")], [], withWrap);

    await run(result);

    expect(resultOf(ask, make.id)).toEqual({ ok: false, error: expect.stringContaining("n9") });
  });
});

describe("a conversation in text", () => {
  test("shows the request and the reply, and is not running after it", async () => {
    const { result } = setup([text("Hello!")]);

    await run(result, "hi");

    expect(summary(result.current.assistant.lines)).toEqual([
      ["user", "hi"],
      ["assistant", "Hello!"],
    ]);
  });

  test("is running while the model has not answered", async () => {
    let answer: (reply: AssistantReply) => void = () => {};
    const { result } = setup([() => new Promise<AssistantReply>((resolve) => (answer = resolve))]);

    void result.current.assistant.send("hi");
    await waitFor(() => expect(result.current.assistant.running).toBe(true));
    answer(text("done"));

    await waitFor(() => expect(result.current.assistant.running).toBe(false));
  });

  test("sends the earlier messages with a follow-up", async () => {
    const { result, ask } = setup([text("A"), text("B")]);

    await run(result, "one");
    await run(result, "two");

    expect(ask.mock.calls[1][1]).toEqual([
      { role: "user", content: "one" },
      { role: "assistant", content: "A" },
      { role: "user", content: "two" },
    ]);
  });

  test("a tool call that the model wrote as text is an error line, not a reply", async () => {
    const { result } = setup([text('{ "tool": "add_element", "parameters": {} }')]);

    await run(result);

    expect(result.current.assistant.lines.at(-1)).toMatchObject({ kind: "error", text: expect.stringContaining("as text") });
  });

  test("shows an error as one error line", async () => {
    const { result } = setup([{ kind: "error", error: "The assistant is not reachable." }]);

    await run(result, "hi");

    expect(summary(result.current.assistant.lines)).toEqual([
      ["user", "hi"],
      ["error", "The assistant is not reachable."],
    ]);
  });

  test("retry after an error sends the same conversation again and goes on", async () => {
    const { result, ask } = setup([
      tools(add(CONTAINER, "root")),
      { kind: "error", error: "The model's quota is used up. Wait, then press Retry." },
      text("done"),
    ]);
    await run(result, "build");
    expect(result.current.assistant.canRetry).toBe(true);

    await act(() => result.current.assistant.retry());

    expect(ask).toHaveBeenCalledTimes(3);
    expect(ask.mock.calls[2][1]).toEqual(ask.mock.calls[1][1]);
    expect(result.current.builder.tree).toHaveLength(1);
    expect(result.current.assistant.lines.filter((line) => line.kind === "user")).toHaveLength(1);
    expect(result.current.assistant.lines.at(-1)).toMatchObject({ kind: "assistant", text: "done" });
    expect(result.current.assistant.canRetry).toBe(false);
  });

  test("there is nothing to retry after a text reply, or before the first request", async () => {
    const { result, ask } = setup([text("A")]);
    expect(result.current.assistant.canRetry).toBe(false);

    await run(result);
    await act(() => result.current.assistant.retry());

    expect(result.current.assistant.canRetry).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  test("clear removes the retry", async () => {
    const { result } = setup([{ kind: "error", error: "The assistant is not reachable." }]);
    await run(result);

    act(() => result.current.assistant.clear());

    expect(result.current.assistant.canRetry).toBe(false);
  });

  test("clear empties the lines and the memory of the model", async () => {
    const { result, ask } = setup([text("A"), text("B")]);
    await run(result, "one");

    act(() => result.current.assistant.clear());
    await run(result, "two");

    expect(result.current.assistant.lines).toHaveLength(2);
    expect(ask.mock.calls[1][1]).toEqual([{ role: "user", content: "two" }]);
  });

  test("ignores an empty request, and a request while a run is active", async () => {
    let answer: (reply: AssistantReply) => void = () => {};
    const { result, ask } = setup([() => new Promise<AssistantReply>((resolve) => (answer = resolve))]);

    await result.current.assistant.send("   ");
    void result.current.assistant.send("one");
    await waitFor(() => expect(result.current.assistant.running).toBe(true));
    await result.current.assistant.send("two");
    answer(text("done"));
    await waitFor(() => expect(result.current.assistant.running).toBe(false));

    expect(ask).toHaveBeenCalledTimes(1);
    expect(result.current.assistant.lines.map((line) => line.text)).toEqual(["one", "done"]);
  });
});

describe("what the model is told", () => {
  test("the outline with aliases, the catalog and the selected alias", async () => {
    const inner = newNode("text");
    const outer = newNode(CONTAINER, [inner]);
    const { result, ask } = setup([text("ok")], [outer]);
    act(() => result.current.builder.toggleSelected(inner.key));

    await run(result);

    expect(ask.mock.calls[0][2]).toEqual({
      outline: [
        {
          alias: "n1",
          elementId: CONTAINER,
          label: "Container",
          holds: "holds any element",
          children: [{ alias: "n2", elementId: "text", label: "Text", holds: "holds nothing", children: [] }],
        },
      ],
      catalog: [
        { id: CONTAINER, label: "Container", hasChildren: true },
        { id: "text", label: "Text", childrenType: "nothing" },
        { id: "solo", label: "Solo", maxChildren: 1 },
        { id: "plain", label: "Plain" },
        { id: "leaf", label: "Leaf", hasChildren: false },
      ],
      selected: "n2",
      view: { viewport: "desktop", dark: false },
    });
  });

  test("the context names the viewport and the color scheme that the canvas shows", async () => {
    const { result, ask } = setup([text("ok")]);
    act(() => result.current.builder.setActiveViewport("tablet"));
    act(() => result.current.builder.setDarkMode(true));

    await run(result);

    expect(ask.mock.calls[0][2].view).toEqual({ viewport: "tablet", dark: true });
  });

  test("each outline node says what it can hold now", async () => {
    const columns = newNode(CONTAINER, [newNode(CONTAINER)]);
    const solo = newNode("solo", [newNode("plain")]);
    const { result, ask } = setup([text("ok")], [columns, newNode(CONTAINER, [solo, newNode("leaf")])]);

    await run(result);

    const holds = (nodes: AssistantContext["outline"]): string[] =>
      nodes.flatMap((node) => [node.holds, ...holds(node.children)]);
    expect(holds(ask.mock.calls[0][2].outline)).toEqual([
      "holds any element",
      "holds any element",
      "holds any element",
      "holds any element, full",
      "holds any element",
      "no children",
    ]);
  });
});

// n1 outer, n2 left, n3 text, n4 right
function twoColumns() {
  const leaf = newNode("text");
  const left = newNode(CONTAINER, [leaf]);
  const right = newNode(CONTAINER);
  return { outer: newNode(CONTAINER, [left, right]), left, leaf };
}

describe("adding elements", () => {
  test("a container lands on the canvas without the structure picker, and the model gets its alias", async () => {
    const first = add(CONTAINER, null);
    const { result, ask } = setup([tools(first), text("done")]);

    await run(result, "add a container");

    expect(shape(result.current.builder.tree)).toEqual([CONTAINER]);
    expect(result.current.builder.placedKey).toBeNull();
    expect(resultOf(ask, first.id)).toMatchObject({ ok: true, node: "n1" });
    expect(summary(result.current.assistant.lines)).toEqual([
      ["user", "add a container"],
      ["applied", "Added Container to the page"],
      ["assistant", "done"],
    ]);
  });

  test("a node that one round added is the parent in the next round", async () => {
    const { result } = setup([
      tools(add(CONTAINER, null)),
      tools(add(CONTAINER, "n1"), add(CONTAINER, "n1")),
      tools(add("text", "n2")),
      text("done"),
    ]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [[CONTAINER, ["text"]], CONTAINER]]]);
  });

  test("one call builds a nested layout from children", async () => {
    const layout = call("add_element", {
      elementId: CONTAINER,
      parent: "root",
      children: [
        { elementId: CONTAINER, children: [{ elementId: "text" }] },
        { elementId: CONTAINER, children: [{ elementId: "text" }] },
      ],
    });
    const { result, ask } = setup([tools(layout), text("done")]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [[CONTAINER, ["text"]], [CONTAINER, ["text"]]]]]);
    expect(resultOf(ask, layout.id)).toMatchObject({ ok: true, node: "n1" });
    expect(result.current.assistant.lines.filter((line) => line.kind === "applied")).toHaveLength(5);
  });

  test("the result of a nested layout lists the alias of each new node", async () => {
    const layout = call("add_element", {
      elementId: CONTAINER,
      parent: "root",
      children: [{ elementId: CONTAINER, children: [{ elementId: "text" }] }, { elementId: CONTAINER }],
    });
    const { result, ask } = setup([tools(layout), text("done")]);

    await run(result);

    expect(resultOf(ask, layout.id)).toMatchObject({
      inserted: ["n1 " + CONTAINER, "  n2 " + CONTAINER, "    n3 text", "  n4 " + CONTAINER],
    });
  });

  test("the result of a single new node has no inserted list", async () => {
    const make = call("add_element", { elementId: CONTAINER, parent: "root" });
    const { result, ask } = setup([tools(make), text("done")]);

    await run(result);

    expect(resultOf(ask, make.id)).not.toHaveProperty("inserted");
  });

  describe("the place among the children", () => {
    const withTwo = () => {
      const first = newNode(CONTAINER, [newNode("text")]);
      const second = newNode(CONTAINER);
      return { first, second };
    };

    test("goes to the end when no position is given", async () => {
      const { first, second } = withTwo();
      const { result } = setup([tools(add(CONTAINER, "root")), text("done")], [first, second]);

      await run(result);

      expect(result.current.builder.tree.map((node) => node.children.length)).toEqual([1, 0, 0]);
      expect(result.current.builder.tree.at(-1)?.key).not.toBe(second.key);
    });

    test("position start goes first, and after goes right behind a sibling", async () => {
      const { first, second } = withTwo();
      const { result } = setup(
        [tools(add(CONTAINER, "root", { position: "start" }), add(CONTAINER, "root", { after: "n1" })), text("done")],
        [first, second]
      );

      await run(result);

      const keys = result.current.builder.tree.map((node) => node.key);
      expect(keys).toHaveLength(4);
      expect(keys.indexOf(first.key)).toBe(1);
      expect(keys[3]).toBe(second.key);
    });

    test("before goes right in front of a sibling", async () => {
      const { first, second } = withTwo();
      const { result } = setup([tools(add(CONTAINER, "root", { before: "n3" })), text("done")], [first, second]);

      await run(result);

      const keys = result.current.builder.tree.map((node) => node.key);
      expect(keys).toHaveLength(3);
      expect(keys[0]).toBe(first.key);
      expect(keys[2]).toBe(second.key);
    });

    test("a move with before puts the node in front of the sibling", async () => {
      const { first, second } = withTwo();
      const { result } = setup([tools(move("n3", "root", { before: "n1" })), text("done")], [first, second]);

      await run(result);

      expect(result.current.builder.tree.map((node) => node.key)).toEqual([second.key, first.key]);
    });

    test("after and before together are rejected with the reason", async () => {
      const { first, second } = withTwo();
      const bad = add(CONTAINER, "root", { after: "n1", before: "n3" });
      const { result, ask } = setup([tools(bad), text("done")], [first, second]);

      await run(result);

      expect(resultOf(ask, bad.id).error).toBe('Use "after" or "before", not both.');
      expect(result.current.builder.tree).toHaveLength(2);
    });

    test("after a sibling, the parent comes from the sibling", async () => {
      const { outer } = twoColumns();
      const added = call("add_element", { elementId: "plain", after: "n3" });
      const { result } = setup([tools(added), text("done")], [outer]);

      await run(result);

      expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [[CONTAINER, ["text", "plain"]], CONTAINER]]]);
    });

    test("a move before a sibling needs no parent", async () => {
      const outer = newNode(CONTAINER, [newNode(CONTAINER, [newNode("text")]), newNode(CONTAINER, [newNode("plain")])]);
      const moved = call("move_element", { node: "n3", before: "n5" });
      const { result } = setup([tools(moved), text("done")], [outer]);

      await run(result);

      expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [CONTAINER, [CONTAINER, ["text", "plain"]]]]]);
    });

    test("a parent that is not the parent of the sibling is rejected, naming the right one", async () => {
      const { outer } = twoColumns();
      const bad = add("plain", "n4", { after: "n3" });
      const { result, ask } = setup([tools(bad), text("done")], [outer]);

      await run(result);

      expect(resultOf(ask, bad.id).error).toBe("Text 3 is in Container 2. Use parent n2, or leave parent out.");
      expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [[CONTAINER, ["text"]], CONTAINER]]]);
    });

    test("a top-level sibling names the page root as its parent", async () => {
      const { first, second } = withTwo();
      const bad = add(CONTAINER, "n1", { after: "n3" });
      const { result, ask } = setup([tools(bad), text("done")], [first, second]);

      await run(result);

      expect(resultOf(ask, bad.id).error).toBe("Container 3 is in the page. Use parent root, or leave parent out.");
    });
  });

  test("children land in the order they are given", async () => {
    const layout = call("add_element", {
      elementId: CONTAINER,
      parent: "root",
      children: [{ elementId: "text" }, { elementId: "plain" }, { elementId: "text" }],
    });
    const { result } = setup([tools(layout), text("done")]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, ["text", "plain", "text"]]]);
  });

  test("a child that fails is reported, and the rest of the layout stays", async () => {
    const layout = call("add_element", {
      elementId: CONTAINER,
      parent: "root",
      children: [{ elementId: "nothing" }, { elementId: CONTAINER }],
    });
    const { result, ask } = setup([tools(layout), text("done")]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [CONTAINER]]]);
    expect(resultOf(ask, layout.id).problems).toEqual([expect.stringContaining("no element with the id nothing")]);
    expect(result.current.assistant.lines.filter((line) => line.kind === "rejected")).toHaveLength(1);
  });

  test("a wrong argument name is named in the reason", async () => {
    const bad = call("add_element", { element_id: CONTAINER, parent: "root" });
    const { result, ask } = setup([tools(bad), text("done")]);

    await run(result);

    expect(resultOf(ask, bad.id).error).toContain("Got: element_id, parent");
  });

  test("calls of one round apply in order, each on the tree that the one before made", async () => {
    const { result } = setup([tools(add(CONTAINER, null), add(CONTAINER, null, { position: "start" }), add(CONTAINER, null)), text("done")]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([CONTAINER, CONTAINER, CONTAINER]);
  });

  test("the selection does not change", async () => {
    const keep = newNode(CONTAINER);
    const { result } = setup([tools(add(CONTAINER, null)), text("done")], [keep]);
    act(() => result.current.builder.toggleSelected(keep.key));

    await run(result);

    expect(result.current.builder.selectedKey).toBe(keep.key);
  });
});

describe("rejected calls", () => {
  test("a partly done add lists the nodes it placed, with their aliases", async () => {
    const partial = call("add_element", {
      elementId: CONTAINER,
      parent: "root",
      children: [{ elementId: CONTAINER, children: [{ elementId: "text", settings: { nonsense: 1 } }] }, { elementId: "nothing:here" }],
    });
    const { result, ask } = setup([tools(partial), text("done")]);

    await run(result);

    const answer = resultOf(ask, partial.id);
    expect(answer.problems).toEqual(expect.arrayContaining([expect.stringContaining("nothing:here")]));
    expect(answer.inserted).toEqual(["n1 " + CONTAINER, "  n2 " + CONTAINER, "    n3 text"]);
  });

  test("an add with a bad setting tells the model that the node is on the page and must not be added again", async () => {
    const bad = call("add_element", { elementId: CONTAINER, parent: "root", settings: { nonsense: 1 } });
    const { result, ask } = setup([tools(describing(CONTAINER), bad), text("done")]);

    await run(result);

    const answer = resultOf(ask, bad.id);
    expect(answer.node).toBe("n1");
    expect(answer.next).toContain("partly successful");
    expect(answer.next).toContain("do not add them again");
  });

  test("a key that is not a setting gives the keys of the element", async () => {
    const bad = call("add_element", { elementId: CARD, parent: "n1", settings: { heading: "Hi" } });
    const { result, ask } = setup([tools(describing(CARD), bad), text("done")], [newNode(CONTAINER)], CARD_ELEMENTS);

    await run(result);

    expect(resultOf(ask, bad.id).problems).toEqual([expect.stringContaining("The keys of Card are: title, kind, source")]);
    expect(resultOf(ask, bad.id).problems[0]).not.toContain("secret");
  });

  // Each seed makes n1 the container, and n2 its first child, if it has one.
  test.each([
    ["an unknown alias", () => add("text", "n9"), () => [newNode(CONTAINER)]],
    ["an unknown element id", () => add("nothing", null), () => [newNode(CONTAINER)]],
  ])("%s gives a red line and an error result, and the tree stays", async (_name, make, seed) => {
    const bad = make();
    const { result, ask } = setup([tools(bad), text("done")], seed());
    const before = shape(result.current.builder.tree);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual(before);
    expect(resultOf(ask, bad.id)).toEqual({ ok: false, error: expect.any(String) });
    expect(result.current.assistant.lines.filter((line) => line.kind === "rejected")).toHaveLength(1);
  });

  test.each([
    ["a missing parent", () => call("add_element", { elementId: CONTAINER }), "required", () => [] as CanvasNode[]],
    ["a bad index", () => call("add_element", { elementId: CONTAINER, parent: "root", position: 0 }), "position must be", () => []],
    ["an element that the parent does not take", () => add("text", "n2"), "does not take", () => [newNode(CONTAINER, [newNode("text")])]],
    ["a full parent", () => add("text", "n2"), "is full", () => [newNode(CONTAINER, [newNode("solo", [newNode("text")])])]],
    ["a move into its own child", () => move("n1", "n2"), "cannot move into itself", () => [newNode(CONTAINER, [newNode(CONTAINER)])]],
    ["a duplicate in a full parent", () => duplicate("n3"), "is full", () => [newNode(CONTAINER, [newNode("solo", [newNode("text")])])]],
    ["an unknown tool", () => call("paint_it_red", {}), "no tool paint_it_red", () => []],
    ["arguments that are not JSON", () => ({ ...call("add_element", {}), argumentError: "The arguments are not valid JSON." }), "not valid JSON", () => []],
  ])("%s gives the reason to the model and to the author", async (_name, make, reason, seed) => {
    const bad = make();
    const { result, ask } = setup([tools(bad), text("done")], seed());

    await run(result);

    expect(resultOf(ask, bad.id).error).toContain(reason);
    expect(result.current.assistant.lines.find((line) => line.kind === "rejected")?.text).toContain(reason);
  });

  test("a rejected call does not stop the other calls of the round", async () => {
    const { result } = setup([tools(add("nothing", null), add(CONTAINER, null)), text("done")]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([CONTAINER]);
    expect(result.current.assistant.lines.map((line) => line.kind)).toEqual(["user", "rejected", "applied", "assistant"]);
  });

});

describe("the end of a run", () => {
  test("has no limit on the number of rounds", async () => {
    const { result, ask } = setup([...Array.from({ length: 8 }, () => tools(add(CONTAINER, null))), text("done")]);

    await run(result);

    expect(ask).toHaveBeenCalledTimes(9);
    expect(result.current.builder.tree).toHaveLength(8);
    expect(result.current.assistant.lines.at(-1)?.kind).toBe("assistant");
  });

  test("an error keeps the changes of the earlier rounds", async () => {
    const { result } = setup([tools(add(CONTAINER, null)), { kind: "error", error: "The assistant is not reachable." }]);

    await run(result);

    expect(result.current.builder.tree).toHaveLength(1);
    expect(result.current.assistant.lines.at(-1)).toMatchObject({ kind: "error", text: "The assistant is not reachable." });
  });

  test("stop ends the wait for the model at once and drops its late reply", async () => {
    const hook: { result?: Hook } = {};
    const { result, ask } = setup([
      () => {
        setTimeout(() => hook.result!.current.assistant.stop());
        return new Promise(() => {});
      },
      tools(add(CONTAINER, null)),
    ]);
    hook.result = result;

    await run(result);

    expect(ask).toHaveBeenCalledTimes(1);
    expect(result.current.builder.tree).toHaveLength(0);
    expect(result.current.assistant.running).toBe(false);
    expect(result.current.assistant.lines.at(-1)).toMatchObject({ kind: "error" });
  });
});

describe("moving, removing and duplicating", () => {
  test("move_element moves a node and shows a line", async () => {
    const { result } = setup([tools(move("n3", "n4")), text("done")], [twoColumns().outer]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [CONTAINER, [CONTAINER, ["text"]]]]]);
    expect(result.current.assistant.lines.map((line) => line.text)).toContain("Moved Text to Container");
  });

  test("a move into the node itself is rejected", async () => {
    const into = move("n1", "n2");
    const { result, ask } = setup([tools(into), text("done")], [twoColumns().outer]);
    const before = shape(result.current.builder.tree);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual(before);
    expect(resultOf(ask, into.id).ok).toBe(false);
  });

  test("remove_element removes a node with its children", async () => {
    const { result } = setup([tools(remove("n2")), text("done")], [twoColumns().outer]);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [CONTAINER]]]);
    expect(result.current.assistant.lines.map((line) => line.text)).toContain("Removed Container");
  });

  test("duplicate_element copies a node, and the model gets the alias of the copy", async () => {
    const dup = duplicate("n2");
    const { result, ask } = setup([tools(dup), tools(remove("n5")), text("done")], [twoColumns().outer]);

    await run(result);

    expect(resultOf(ask, dup.id, 1)).toMatchObject({ ok: true, node: "n5" });
    expect(shape(result.current.builder.tree)).toEqual([[CONTAINER, [[CONTAINER, ["text"]], CONTAINER]]]);
  });

  test("the selection stays after a move and a duplicate", async () => {
    const { outer, leaf } = twoColumns();
    const { result } = setup([tools(move("n3", "n4"), duplicate("n4")), text("done")], [outer]);
    act(() => result.current.builder.toggleSelected(leaf.key));

    await run(result);

    expect(result.current.builder.selectedKey).toBe(leaf.key);
  });

  test("the selection clears when the assistant removes the selected node or an ancestor of it", async () => {
    const { outer, leaf } = twoColumns();
    const { result } = setup([tools(remove("n2")), text("done")], [outer]);
    act(() => result.current.builder.toggleSelected(leaf.key));

    await run(result);

    expect(result.current.builder.selectedKey).toBeNull();
  });

  test("a node that the author removes during a run is an unknown alias", async () => {
    const { outer, left } = twoColumns();
    const attempt = move("n3", "n4");
    const hook: { result?: Hook } = {};
    const { result, ask } = setup(
      [
        async () => {
          act(() => hook.result!.current.builder.remove(left.key));
          await waitFor(() => expect(hook.result!.current.builder.nodeByKey(left.key)).toBeUndefined());
          return tools(attempt);
        },
        text("done"),
      ],
      [outer]
    );
    hook.result = result;

    await run(result);

    expect(resultOf(ask, attempt.id)).toEqual({ ok: false, error: expect.stringContaining("n3") });
  });
});

const CARD = "widgets:card";
const CARD_ELEMENTS = [
  ...ELEMENTS,
  element(CARD, {
    label: "Card",
    sections: { main: "Main" },
    settings: [
      { key: "title", type: "text", label: "Title", description: "Shown in the header.", agentDescription: "The card title.", section: "main" },
      { key: "kind", type: "select", label: "Kind", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a" },
      { key: "source", type: "select", label: "Source", options: "file:/x.mjs;function:list" },
      { key: "size", type: "number", label: "Size", min: 1, max: 9 },
      { key: "body", type: "richtext", label: "Body", default: [{ tag: "p", children: ["Card ", { tag: "b", children: ["text"] }] }] },
      { key: "secret", type: "hidden" },
      {
        key: "links",
        type: "repeater",
        label: "Links",
        fields: [
          { key: "text", type: "text", label: "Text", description: "The link text." },
          { key: "target", type: "select", label: "Target", options: [{ value: "_self", label: "Same" }] },
        ],
      },
      {
        key: "image",
        type: "text",
        label: "Image",
        condition: { terms: [{ name: "kind", value: "a" }, { name: "size", operator: ">", value: 2 }] },
      },
    ],
    styleSettings: [
      { key: "tone", type: "color", label: "Tone", cssVariable: "--card-tone", hoverCssVariable: "--card-tone-h", supportsDarkmode: true },
      {
        key: "titleTypography",
        type: "typography",
        label: "Title",
        cssVariable: {} as never,
      },
    ],
  } as Partial<SerializedPageElement>),
].map((entry) => (entry.id === CARD ? { ...entry, styleSettings: styleFields(entry.styleSettings) } : entry));

describe("describe_element", () => {
  beforeEach(() => loadSettingOptions.mockReset().mockResolvedValue([]));

  async function describeElement(elementId: string) {
    const described = call("describe_element", { elementId });
    const { result, ask } = setup([tools(described), text("done")], [], CARD_ELEMENTS);
    await run(result);
    return resultOf(ask, described.id);
  }

  test("tells that this in customCss is a div around the markup of an element", async () => {
    expect((await describeElement(CARD)).result.box).toContain("this is a div around the markup");
  });

  test("tells that this is the tag of a structural element itself", async () => {
    const described = call("describe_element", { elementId: "frame" });
    const frame = element("frame", { label: "Frame", hasChildren: true, elementType: "structural" });
    const { result, ask } = setup([tools(described), text("done")], [], [...ELEMENTS, frame]);

    await run(result);

    expect(resultOf(ask, described.id).result.box).toContain("this is the tag of the element itself");
  });

  describe("the preview", () => {
    const NOTE = "widgets:note";
    const noteElements = [...ELEMENTS, element(NOTE, { label: "Note" })];
    const structuralElements = noteElements.map((entry) =>
      entry.id === CONTAINER ? { ...entry, elementType: "structural" as const } : entry
    );

    beforeEach(() => {
      document.head.innerHTML =
        "<style>.np-core-container { padding: 10px; row-gap: 20px; display: flex; } .np-widgets-note { margin: 8px; }</style>";
      document.body.innerHTML = '<div class="np-canvas np-main-content"></div>';
      builderComponents[NOTE] = function Note() {
        return createElement("p", { style: { fontSize: "18px" } }, "Hello");
      };
    });
    afterEach(() => {
      delete builderComponents[NOTE];
      document.head.innerHTML = "";
    });

    async function preview(elementId: string, elements = noteElements) {
      const described = call("describe_element", { elementId });
      const { result, ask } = setup([tools(described), text("done")], [], elements);
      await run(result);
      return { result, described: resultOf(ask, described.id).result };
    }

    test("gives the markup of an element in its wrapper div", async () => {
      const { described } = await preview(NOTE);

      expect(described.html).toBe('<div class="np-widgets-note"><p style="font-size: 18px;">Hello</p></div>');
    });

    test("gives the markup of a structural element with no wrapper", async () => {
      const { described } = await preview(CONTAINER, structuralElements);

      expect(described.html).toMatch(/^<div class="np-core-container /);
    });

    test("gives the spacing, the layout and the fonts that the page CSS applies", async () => {
      const container = (await preview(CONTAINER)).described;
      const note = (await preview(NOTE)).described;

      expect(container.computedStyle).toMatchObject({ padding: "10px", layout: { display: "flex", rowGap: "20px" } });
      expect(note.computedStyle).toMatchObject({ margin: "8px", texts: [{ tag: "p", text: "Hello", fontSize: "18px" }] });
    });

    test("leaves nothing on the page, and the tree does not change", async () => {
      const { result } = await preview(NOTE);

      expect(document.querySelector(".np-main-content")?.children).toHaveLength(0);
      expect(result.current.builder.tree).toEqual([]);
    });

    test("works without a canvas on the page", async () => {
      document.body.innerHTML = "";

      expect((await preview(NOTE)).described.html).toContain("Hello");
      expect(document.querySelector('[style*="-9999px"]')).toBeNull();
    });

    test.each([
      ["has no component in the builder", "widgets:nothing", [...noteElements, element("widgets:nothing")]],
      ["loads data from the server", NOTE, noteElements.map((entry) => (entry.id === NOTE ? { ...entry, hasInitialData: true } : entry))],
    ])("an element that %s has no markup, and the fields still show", async (_name, id, elements) => {
      const { described } = await preview(id, elements);

      expect(described).not.toHaveProperty("html");
      expect(described).not.toHaveProperty("computedStyle");
      expect(described).toHaveProperty("content");
    });

    test("an element that fails to render has no markup, and the fields still show", async () => {
      builderComponents[NOTE] = () => {
        throw new Error("needs a context");
      };

      const { described } = await preview(NOTE);

      expect(described).not.toHaveProperty("html");
      expect(described).toHaveProperty("content");
      expect(document.querySelector(".np-main-content")?.children).toHaveLength(0);
    });
  });

  test("lists the content fields with their properties", async () => {
    loadSettingOptions.mockResolvedValue([{ value: "x", label: "X" }]);

    const { result } = await describeElement(CARD);

    const byKey = Object.fromEntries(result.content.map((field: { key: string }) => [field.key, field]));
    expect(byKey.title).toEqual({
      key: "title",
      type: "text",
      label: "Title",
      section: "Main",
      description: "The card title.",
      hover: false,
      dark: false,
    });
    expect(byKey.kind).toMatchObject({ options: ["a", "b"], default: "a" });
    expect(byKey.size).toMatchObject({ min: 1, max: 9 });
    expect(byKey.body).not.toHaveProperty("description");
    expect(byKey.image.condition).toBe("shown when kind = a and size > 2");
  });

  test("falls back to the normal description, and hides hidden fields", async () => {
    const { result } = await describeElement(CARD);
    const keys = result.content.map((field: { key: string }) => field.key);

    expect(keys).not.toContain("secret");
    const links = result.content.find((field: { key: string }) => field.key === "links");
    expect(links.fields).toEqual([
      { key: "text", type: "text", label: "Text", description: "The link text." },
      { key: "target", type: "select", label: "Target", options: ["_self"] },
    ]);
  });

  test("loads the options of a loader source through the options loader", async () => {
    loadSettingOptions.mockResolvedValue([{ value: "x", label: "X" }, { value: "y", label: "Y" }]);

    const { result } = await describeElement(CARD);

    expect(loadSettingOptions).toHaveBeenCalledWith(CARD, "source", {});
    expect(result.content.find((field: { key: string }) => field.key === "source").options).toEqual(["x", "y"]);
  });

  test("lists the style fields with hover and dark support, and typography with its parts and unit keys", async () => {
    const { result } = await describeElement(CARD);

    const [tone, typography] = result.style;
    expect(tone).toMatchObject({ key: "tone", type: "color", hover: true, dark: true });
    expect(typography.key).toBe("titleTypography");
    expect(typography.parts).toEqual(
      expect.arrayContaining([
        { key: "fontSize", type: "number", unitKey: "fontSizeUnit", units: ["px", "em", "rem", "%"] },
        { key: "lineHeight", type: "number" },
        { key: "fontWeight", type: "text", options: expect.arrayContaining(["400", "700"]) },
        { key: "color", type: "color" },
      ])
    );
  });

  test("a rich text default is HTML, the form that set_settings takes", async () => {
    const { result } = await describeElement(CARD);

    expect(result.content.find((field: { key: string }) => field.key === "body").default).toBe("<p>Card <b>text</b></p>");
  });

  test("an unknown element id is an error", async () => {
    expect(await describeElement("nope:nothing")).toEqual({ ok: false, error: expect.stringContaining("nope:nothing") });
  });
});

describe("describe_advanced", () => {
  async function describeAdvanced(args: Record<string, unknown>) {
    const described = call("describe_advanced", args);
    const { result, ask } = setup([tools(described), text("done")]);
    await run(result);
    return resultOf(ask, described.id);
  }

  test("lists the host fields by group, with the fields that have one value for all viewports", async () => {
    const { result } = await describeAdvanced({});

    expect(Object.keys(result)).toEqual(expect.arrayContaining(["spacing", "border", "customCss"]));
    expect(result.spacing[0]).toMatchObject({ key: "padding", type: "dimensions", label: "Padding", hover: true, dark: false });
    expect(result.customCss[0]).toMatchObject({ key: "customCss", allViewports: true });
    expect(result.spacing[0]).not.toHaveProperty("allViewports");
  });

  test("with a group, lists only that group", async () => {
    const { result } = await describeAdvanced({ group: "spacing" });

    expect(Object.keys(result)).toEqual(["spacing"]);
    expect(result.spacing.map((field: { key: string }) => field.key)).toEqual(["padding", "margin"]);
  });

  test("an unknown group is an error that lists the groups", async () => {
    expect(await describeAdvanced({ group: "nope" })).toEqual({
      ok: false,
      error: expect.stringMatching(/nope.*spacing.*border/),
    });
  });
});

// The canvas of the test: one box for each node, with its node class.
function mount(html: string) {
  document.body.innerHTML = html;
}
const box = (node: CanvasNode, inner = "", attributes = "") =>
  `<div class="np-${node.elementId.replace(/\W/g, "-")} ${nodeClass(node.key)}" ${attributes}>${inner}</div>`;

describe("select_element", () => {
  test("selects the node, scrolls it into view, and sends the selection with the next request", async () => {
    const inner = newNode("text");
    const outer = newNode(CONTAINER, [inner]);
    mount(box(outer, box(inner, "Hello")));
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const select = call("select_element", { node: "n2" });
    const { result, ask } = setup([tools(select), text("done")], [outer]);

    await run(result);

    expect(result.current.builder.selectedKey).toBe(inner.key);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(document.querySelector(`.${nodeClass(inner.key)}`));
    expect(ask.mock.calls[1][2].selected).toBe("n2");
    expect(resultOf(ask, select.id)).toMatchObject({ ok: true });
  });

  test("selecting a node that is selected keeps it selected", async () => {
    const only = newNode(CONTAINER);
    mount(box(only));
    const { result } = setup([tools(call("select_element", { node: "n1" })), text("done")], [only]);
    act(() => result.current.builder.toggleSelected(only.key));

    await run(result);

    expect(result.current.builder.selectedKey).toBe(only.key);
  });

  test("an unknown alias is an error", async () => {
    const select = call("select_element", { node: "n9" });
    const { result, ask } = setup([tools(select), text("done")]);

    await run(result);

    expect(resultOf(ask, select.id)).toEqual({ ok: false, error: expect.stringContaining("n9") });
  });
});

describe("find_nodes_by_keyword", () => {
  async function find(search: unknown, seed: CanvasNode[], html: string) {
    mount(html);
    const found = call("find_nodes_by_keyword", { search });
    const { result, ask } = setup([tools(found), text("done")], seed);
    await run(result);
    return resultOf(ask, found.id);
  }

  test("finds text without regard to case, and a match belongs to the innermost node", async () => {
    const heading = newNode("text");
    const outer = newNode(CONTAINER, [heading]);

    const { result } = await find("PRICING", [outer], box(outer, box(heading, "Our pricing plans")));

    expect(result).toEqual(['n2 text in n1: "Our pricing plans"']);
  });

  test("finds an attribute, and gives the parent path from the nearest parent up", async () => {
    const image = newNode("plain");
    const column = newNode(CONTAINER, [image]);
    const outer = newNode(CONTAINER, [column]);
    const html = box(outer, box(column, box(image, '<img src="/a.webp" alt="Team photo">')));

    const { result } = await find("team", [outer], html);

    expect(result).toEqual(['n3 plain in n2 < n1: "Team photo"']);
  });

  test.each(["title", "href", "src", "placeholder"])("looks in the %s attribute", async (attribute) => {
    const only = newNode("plain");

    const { result } = await find("needle", [only], box(only, `<a ${attribute}="a needle here">x</a>`));

    expect(result).toEqual([expect.stringContaining("n1 plain in root")]);
  });

  test("a top-level node is in root, and no match says so", async () => {
    const only = newNode(CONTAINER);

    expect((await find("nothing", [only], box(only, "text"))).result).toEqual(["No node matches."]);
  });

  test("returns at most 20 lines and counts the rest", async () => {
    const items = Array.from({ length: 25 }, () => newNode("text"));
    const outer = newNode(CONTAINER, items);

    const { result } = await find("item", [outer], box(outer, items.map((node) => box(node, "item")).join("")));

    expect(result).toHaveLength(21);
    expect(result[20]).toBe("5 more matches. Use a more specific search.");
  });

  test("cuts a long text to a snippet of about 60 characters around the match", async () => {
    const only = newNode("text");
    const long = `${"a".repeat(80)} needle ${"b".repeat(80)}`;

    const { result } = await find("needle", [only], box(only, long));

    expect(result[0].length).toBeLessThan(110);
    expect(result[0]).toMatch(/^n1 text in root: "\.\.\.a+ needle b+\.\.\."$/);
  });

  test("an empty search is an error", async () => {
    expect(await find("", [], "")).toEqual({ ok: false, error: expect.stringContaining("search") });
  });
});

describe("inspect_element_html", () => {
  async function inspect(node: string, seed: CanvasNode[], html: string) {
    mount(html);
    const inspected = call("inspect_element_html", { node });
    const { result, ask } = setup([tools(inspected), text("done")], seed);
    await run(result);
    return resultOf(ask, inspected.id);
  }

  test("simplifies the HTML of a node by the seven rules", async () => {
    const heading = newNode("text");
    const outer = newNode(CONTAINER, [heading]);
    const long = "x".repeat(100);
    const html = box(
      outer,
      `<div data-builder-ui="">chrome</div>${box(heading, "Title", 'style="color:red" onclick="x()" data-a="1"')}` +
        `<svg viewBox="0 0 1 1"><path d="M0"/></svg><img src="/a.webp" alt="A" data-foo="1" aria-hidden="true" width="10"><p>${long}</p>`,
      'id="main" aria-label="a"'
    );

    const { result } = await inspect("n1", [outer], html);

    expect(result).toBe(
      '<div class="np-core-container" id="main" node="n1">' +
        '<div class="np-text" style="color:red" node="n2">Title</div>' +
        "<svg>[...svg...]</svg>" +
        '<img src="/a.webp" alt="A">' +
        `<p>${"x".repeat(80)}[...text...]</p>` +
        "</div>"
    );
  });

  test("cuts the result at 6000 characters", async () => {
    const only = newNode(CONTAINER);
    const html = box(only, "<p>word</p>".repeat(1000));

    const { result } = await inspect("n1", [only], html);

    expect(result).toHaveLength(6000 + "[cut]".length);
    expect(result.endsWith("[cut]")).toBe(true);
  });

  test("a node that is not on the canvas is an error", async () => {
    const only = newNode(CONTAINER);

    expect(await inspect("n1", [only], "")).toEqual({ ok: false, error: expect.stringContaining("canvas") });
  });

  test("the chat shows a line that opens the node", async () => {
    const only = newNode(CONTAINER);
    mount(box(only));
    const { result } = setup([tools(call("inspect_element_html", { node: "n1" })), text("done")], [only]);

    await run(result);

    expect(result.current.assistant.lines.find((line) => line.kind === "applied")).toMatchObject({
      text: "Read the HTML of Container",
      node: only.key,
    });
    expect(result.current.assistant.exportChat()).toContain("## Tool call inspect_element_html");
  });

});

describe("measure_node", () => {
  // jsdom has no layout, so each test gives the boxes their places.
  function place(node: CanvasNode, left: number, top: number, width: number, height: number) {
    const element = document.querySelector(`.${nodeClass(node.key)}`)!;
    element.getBoundingClientRect = () => ({ left, top, width, height }) as DOMRect;
  }

  async function measure(node: string, seed: CanvasNode[], html: string, places: () => void = () => {}) {
    mount(html);
    places();
    const measured = call("measure_node", { node });
    const { result, ask } = setup([tools(measured), text("done")], seed);
    await run(result);
    return resultOf(ask, measured.id);
  }

  test("gives the size of the box, its place in the parent box and its spacing", async () => {
    const inner = newNode("text");
    const outer = newNode(CONTAINER, [inner]);
    const html = box(outer, box(inner, "Hi", 'style="padding: 4px 8px; margin: 0px 0px 12px 0px"'), 'style="padding: 10px"');

    const { result } = await measure("n2", [outer], html, () => {
      place(outer, 100, 50, 500, 200);
      place(inner, 110, 60, 480.4, 40);
    });

    expect(result.box).toEqual(
      expect.objectContaining({ width: 480, height: 40, left: 10, top: 10, padding: "4px 8px", margin: "0px 0px 12px" })
    );
  });

  test("a top-level node has no place in a parent", async () => {
    const only = newNode(CONTAINER);

    const { result } = await measure("n1", [only], box(only), () => place(only, 0, 0, 900, 100));

    expect(result.box).not.toHaveProperty("left");
    expect(result.box).toMatchObject({ width: 900, padding: "0px" });
  });

  test("gives the layout of the inner box that holds the children", async () => {
    const child = newNode("text");
    const outer = newNode(CONTAINER, [child]);
    const html = box(
      outer,
      `<div class="np-core-container__inner" style="display: flex; flex-direction: column; justify-content: center; align-items: start; row-gap: 20px; column-gap: 20px">${box(child, "Hi")}</div>`
    );

    const { result } = await measure("n1", [outer], html);

    expect(result.layout).toMatchObject({
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      alignItems: "start",
      rowGap: "20px",
      columnGap: "20px",
    });
  });

  test("a box that is not flex or grid has no layout", async () => {
    const only = newNode("text");

    const { result } = await measure("n1", [only], box(only, "Hi"));

    expect(result).not.toHaveProperty("layout");
  });

  test("gives the font of each own text, without the texts of nested nodes", async () => {
    const nested = newNode("text");
    const outer = newNode(CONTAINER, [nested]);
    const html = box(
      outer,
      '<h2 style="font-family: Georgia; font-size: 32px; font-weight: 700; line-height: 40px; text-align: center; color: rgb(17, 17, 17)">Fresh bread</h2>' +
        box(nested, "<p>Not mine</p>")
    );

    const { result } = await measure("n1", [outer], html);

    expect(result.texts).toEqual([
      expect.objectContaining({
        tag: "h2",
        text: "Fresh bread",
        fontFamily: "Georgia",
        fontSize: "32px",
        fontWeight: "700",
        lineHeight: "40px",
        textAlign: "center",
        color: "rgb(17, 17, 17)",
      }),
    ]);
  });

  test("an unknown alias and a node that is not on the canvas are errors", async () => {
    const only = newNode(CONTAINER);

    expect(await measure("n9", [only], box(only))).toEqual({ ok: false, error: expect.stringContaining("n9") });
    expect(await measure("n1", [only], "")).toEqual({ ok: false, error: expect.stringContaining("canvas") });
  });
});

describe("applied_css", () => {
  const SHEET = [
    ":where(.np-core-container) { padding: 10px; width: 100%; }",
    ".np-core-container { padding: 20px; color: red; }",
    "@media (max-width: 767px) { .np-core-container { padding: 4px; } }",
    ".np-core-container p { font-size: 18px !important; margin: 0; }",
    "p { font-size: 12px; margin: 5px; }",
    ".other { color: blue; }",
  ].join("\n");

  beforeEach(() => {
    stylesheetServer.getOriginalStylesheets.mockReset().mockResolvedValue([{ name: "theme", css: SHEET }]);
  });

  // The canvas has a width, and the stylesheet of the page is on it.
  function mountCanvas(html: string, width = 1000, sheet = "theme") {
    document.body.innerHTML = `<link data-name="${sheet}"><div class="np-canvas">${html}</div>`;
    Object.defineProperty(document.querySelector(".np-canvas"), "clientWidth", { value: width, configurable: true });
  }

  async function applied(node: string, seed: CanvasNode[]) {
    const read = call("applied_css", { node });
    const { result, ask } = setup([tools(read), text("done")], seed);
    await run(result);
    return { reply: resultOf(ask, read.id), ask, id: read.id };
  }

  test("gives the rules that win for the node and the elements inside it, as the author wrote them", async () => {
    const only = newNode(CONTAINER);
    mountCanvas(box(only, "<p>Hi</p>"));

    const { reply } = await applied("n1", [only]);

    expect(reply.result.width).toBe(1000);
    expect(reply.result.elements).toEqual([
      {
        element: "div.np-core-container",
        rules: [
          { selector: ":where(.np-core-container)", specificity: "0,0,0", source: "theme", declarations: { width: "100%" } },
          { selector: ".np-core-container", specificity: "0,1,0", source: "theme", declarations: { padding: "20px", color: "red" } },
        ],
      },
      {
        element: "p",
        rules: [
          { selector: ".np-core-container p", specificity: "0,1,1", source: "theme", declarations: { "font-size": "18px !important", margin: "0px" } },
        ],
      },
    ]);
  });

  test("a media query counts for the width of the canvas, and the rule that comes later wins", async () => {
    const only = newNode(CONTAINER);
    mountCanvas(box(only), 600);

    const { reply } = await applied("n1", [only]);

    const rules = reply.result.elements[0].rules;
    expect(rules.find((rule: { media?: string }) => rule.media)).toMatchObject({
      media: "(max-width: 767px)",
      declarations: { padding: "4px" },
    });
    expect(rules.find((rule: { selector: string; media?: string }) => rule.selector === ".np-core-container" && !rule.media)).toMatchObject({
      declarations: { color: "red" },
    });
    expect(JSON.stringify(rules)).not.toContain("20px");
  });

  test("a stylesheet that is not on the canvas is left out", async () => {
    const only = newNode(CONTAINER);
    mountCanvas(box(only), 1000, "other-sheet");

    const { reply } = await applied("n1", [only]);

    expect(reply.result.elements).toEqual([]);
  });

  test("the elements of another node are not listed", async () => {
    const inner = newNode("text");
    const outer = newNode(CONTAINER, [inner]);
    mountCanvas(box(outer, box(inner, "<p>Hi</p>")));

    const { reply } = await applied("n1", [outer]);

    expect(reply.result.elements.map((entry: { element: string }) => entry.element)).toEqual(["div.np-core-container"]);
  });

  test("the files are read once for the whole chat", async () => {
    const only = newNode(CONTAINER);
    mountCanvas(box(only));
    const first = call("applied_css", { node: "n1" });
    const second = call("applied_css", { node: "n1" });
    const { result } = setup([tools(first), tools(second), text("done")], [only]);

    await run(result);

    expect(stylesheetServer.getOriginalStylesheets).toHaveBeenCalledTimes(1);
    expect(stylesheetServer.getOriginalStylesheets).toHaveBeenCalledWith("page");
  });

  test("files that cannot be read are an error, and the next call reads them again", async () => {
    stylesheetServer.getOriginalStylesheets.mockRejectedValueOnce(new Error("down"));
    const only = newNode(CONTAINER);
    mountCanvas(box(only));
    const first = call("applied_css", { node: "n1" });
    const second = call("applied_css", { node: "n1" });
    const { result, ask } = setup([tools(first), tools(second), text("done")], [only]);

    await run(result);

    expect(resultOf(ask, first.id)).toEqual({ ok: false, error: expect.stringContaining("could not be read") });
    expect(resultOf(ask, second.id)).toMatchObject({ ok: true });
  });

  test("an unknown alias and a node that is not on the canvas are errors", async () => {
    const only = newNode(CONTAINER);
    mountCanvas("");

    expect((await applied("n9", [only])).reply).toEqual({ ok: false, error: expect.stringContaining("n9") });
    expect((await applied("n1", [only])).reply).toEqual({ ok: false, error: expect.stringContaining("canvas") });
  });
});

describe("get_settings and set_settings", () => {
  const getSettings = (node = "n1") => call("get_settings", { node });
  const setSettings = (values: Record<string, unknown>, node = "n1") => call("set_settings", { node, values });

  function card(settings: Record<string, unknown> = {}) {
    return { ...newNode(CARD), settings };
  }

  async function runCalls(calls: AssistantToolCall[], seed: CanvasNode, styles: StyleMap = {}) {
    const { result, ask } = setup([tools(...calls), text("done")], [], CARD_ELEMENTS);
    act(() => result.current.builder.replaceTree([seed], styles));
    await run(result);
    return { result, ask };
  }

  const stored = (result: Hook, node: CanvasNode, key: string) =>
    result.current.builder.nodeByKey(node.key)?.settings[key];
  const desktop = (result: Hook, node: CanvasNode, key: string) =>
    result.current.builder.styles.viewports?.desktop?.[node.key]?.[key];

  test("one set_settings call with two values is one undo step", async () => {
    const node = card();
    const { result } = await runCalls([setSettings({ title: "Hi", backgroundColor: "#00f" })], node);
    expect(stored(result, node, "title")).toBe("Hi");
    expect(desktop(result, node, "backgroundColor")).toBeDefined();

    act(() => result.current.builder.undo());

    expect(stored(result, node, "title")).toBeUndefined();
    expect(desktop(result, node, "backgroundColor")).toBeUndefined();
  });

  describe("get_settings", () => {
    test("returns only the values that are set, by tab and viewport, with suffix keys and the all group", async () => {
      const node = card({ title: "Our plans", body: [{ tag: "p", children: ["Hi ", { tag: "b", children: ["there"] }] }], cssId: "hero" });
      const styles: StyleMap = {
        viewports: {
          desktop: {
            [node.key]: {
              titleTypography: { value: { default: { fontSize: 32 } } },
              backgroundColor: { value: { default: "#fff", dark: "#111" }, hoverValue: { default: "#eee" } },
            },
          },
          mobile: { [node.key]: { titleTypography: { value: { default: { fontSize: 24 } } } } },
        },
        nodes: { [node.key]: { customCss: "this { color: red; }", hideOn: ["mobile"] } },
      };
      const read = getSettings();

      const { ask } = await runCalls([read], node, styles);

      expect(resultOf(ask, read.id)).toEqual({
        ok: true,
        result: {
          content: { title: "Our plans", body: "<p>Hi <b>there</b></p>" },
          style: { desktop: { titleTypography: { fontSize: 32 } }, mobile: { titleTypography: { fontSize: 24 } } },
          advanced: {
            desktop: { backgroundColor: "#fff", "backgroundColor:hover": "#eee", "backgroundColor:dark": "#111" },
            all: { cssId: "hero", customCss: "this { color: red; }", hideOn: ["mobile"] },
          },
        },
      });
    });

    test("an element with no values gives empty groups", async () => {
      const read = getSettings();

      const { ask } = await runCalls([read], card());

      expect(resultOf(ask, read.id)).toEqual({ ok: true, result: { content: {}, style: {}, advanced: {} } });
    });
  });

    describe("viewports and suffixes", () => {
      const at = (result: Hook, node: CanvasNode, viewport: string, key: string) =>
        result.current.builder.styles.viewports?.[viewport]?.[node.key]?.[key];
      const setOn = (viewport: string, values: Record<string, unknown>) =>
        call("set_settings", { node: "n1", values, viewport });

      test("viewport writes the Style and Advanced keys there, and desktop stays as it was", async () => {
        const node = card();

        const { result } = await runCalls([setOn("mobile", { tone: "#111", backgroundColor: "#222" })], node);

        expect(at(result, node, "mobile", "tone")).toEqual({ value: { default: "#111" } });
        expect(at(result, node, "mobile", "backgroundColor")).toEqual({ value: { default: "#222" } });
        expect(result.current.builder.styles.viewports?.desktop).toBeUndefined();
      });

      test("content keys and fields with one value for all viewports ignore the viewport", async () => {
        const node = card();

        const { result } = await runCalls([setOn("tablet", { title: "T", customCss: "this { color: red; }" })], node);

        expect(stored(result, node, "title")).toBe("T");
        expect(result.current.builder.styles.nodes?.[node.key]).toEqual({ customCss: "this { color: red; }" });
        expect(result.current.builder.styles.viewports).toBeUndefined();
      });

      test("an unknown viewport is an error and nothing is set", async () => {
        const set = setOn("watch", { tone: "#111" });
        const node = card();

        const { result, ask } = await runCalls([set], node);

        expect(resultOf(ask, set.id)).toEqual({ ok: false, error: expect.stringContaining("watch") });
        expect(result.current.builder.styles.viewports).toBeUndefined();
      });

      test("a partial typography value merges into the stored value of the same viewport only", async () => {
        const node = card();
        const styles: StyleMap = {
          viewports: {
            desktop: { [node.key]: { titleTypography: { value: { default: { fontSize: 32, color: "#111" } } } } },
            mobile: { [node.key]: { titleTypography: { value: { default: { lineHeight: 2 } } } } },
          },
        };

        const { result } = await runCalls([setOn("mobile", { titleTypography: { fontSize: 24 } })], node, styles);

        expect(at(result, node, "mobile", "titleTypography")).toEqual({ value: { default: { lineHeight: 2, fontSize: 24 } } });
        expect(desktop(result, node, "titleTypography")).toEqual({ value: { default: { fontSize: 32, color: "#111" } } });
      });

      test("each suffix writes its own part and mode, and a key without one writes the light value", async () => {
        const node = card();

        const { result } = await runCalls(
          [setSettings({ tone: "#1", "tone:hover": "#2", "tone:dark": "#3", "tone:darkHover": "#4" })],
          node
        );

        expect(desktop(result, node, "tone")).toEqual({
          value: { default: "#1", dark: "#3" },
          hoverValue: { default: "#2", dark: "#4" },
        });
      });

      test("null on a suffix key resets only that part", async () => {
        const node = card();
        const styles: StyleMap = {
          viewports: { desktop: { [node.key]: { tone: { value: { default: "#1", dark: "#3" }, hoverValue: { default: "#2" } } } } },
        };

        const { result } = await runCalls([setSettings({ "tone:dark": null, "tone:hover": "#5" })], node, styles);

        expect(desktop(result, node, "tone")).toEqual({ value: { default: "#1" }, hoverValue: { default: "#5" } });
      });

      test("a suffix goes with a viewport", async () => {
        const node = card();

        const { result } = await runCalls([setOn("mobile", { "tone:hover": "#2" })], node);

        expect(at(result, node, "mobile", "tone")).toEqual({ hoverValue: { default: "#2" } });
      });

      test("a field without hover rejects the hover key and does not write the normal value", async () => {
        const set = setSettings({ title: "T", "backgroundType:hover": "gradient" });
        const node = card();

        const { result, ask } = await runCalls([set], node);

        expect(desktop(result, node, "backgroundType")).toBeUndefined();
        expect(resultOf(ask, set.id).problems).toEqual(["backgroundType has no hover value, so backgroundType:hover is not set."]);
        expect(resultOf(ask, set.id).warnings).toBeUndefined();
      });

      test("a field without dark rejects the dark key and does not write the light value", async () => {
        const set = setSettings({ title: "T", "backgroundType:dark": "gradient", "backgroundType:darkHover": "gradient" });
        const node = card();

        const { result, ask } = await runCalls([set], node);

        expect(desktop(result, node, "backgroundType")).toBeUndefined();
        expect(resultOf(ask, set.id).problems).toEqual([
          "backgroundType has no dark value, so backgroundType:dark is not set.",
          "backgroundType has no dark value, so backgroundType:darkHover is not set.",
        ]);
        expect(resultOf(ask, set.id).warnings).toBeUndefined();
      });

      test("a content field rejects a suffix and keeps its value", async () => {
        const set = setSettings({ title: "T", "title:hover": "X" });
        const node = card();

        const { result, ask } = await runCalls([set], node);

        expect(stored(result, node, "title")).toBe("T");
        expect(resultOf(ask, set.id).problems).toEqual(["title has no hover value, so title:hover is not set."]);
      });

      test("get_settings shows every viewport with the suffix keys after set_settings", async () => {
        const node = card();
        const read = call("get_settings", { node: "n1" });

        const { ask } = await runCalls(
          [setOn("mobile", { "tone:darkHover": "#4", tone: "#1" }), setSettings({ "tone:hover": "#2" }), read],
          node
        );

        expect(resultOf(ask, read.id).result.style).toEqual({
          desktop: { "tone:hover": "#2" },
          mobile: { tone: "#1", "tone:darkHover": "#4" },
        });
      });
    });

    describe("settings on add_element", () => {
      const layoutIn = (result: Hook) => result.current.builder.tree[0];
      const colorOf = (result: Hook, key: string) =>
        result.current.builder.styles.viewports?.desktop?.[key]?.backgroundColor;

      test("the new node gets its settings on desktop", async () => {
        const layout = call("add_element", {
          elementId: CONTAINER,
          parent: "root",
          children: [
            {
              elementId: CARD,
              settings: { title: "Hi", tone: "#00f", "tone:hover": "#11f", backgroundColor: "#fff" },
            },
          ],
        });
        const { result, ask } = setup([tools(describing(CARD), layout), text("done")], [], CARD_ELEMENTS);

        await run(result);

        const added = layoutIn(result).children[0];
        expect(added.settings.title).toBe("Hi");
        const styles = result.current.builder.styles.viewports?.desktop?.[added.key];
        expect(styles?.tone).toEqual({ value: { default: "#00f" }, hoverValue: { default: "#11f" } });
        expect(colorOf(result, added.key)).toEqual({ value: { default: "#fff" } });
        expect(resultOf(ask, layout.id)).toMatchObject({ ok: true, node: "n1" });
      });

      test("each item of nested children takes its own settings", async () => {
        const layout = call("add_element", {
          elementId: CONTAINER,
          parent: "root",
          settings: { backgroundColor: "#eee" },
          children: [
            { elementId: CONTAINER, settings: { backgroundColor: "#111" }, children: [{ elementId: "text" }] },
            { elementId: CONTAINER, settings: { backgroundColor: "#222" } },
          ],
        });
        const { result } = setup([tools(describing(CONTAINER), layout), text("done")]);

        await run(result);

        const outer = layoutIn(result);
        expect(colorOf(result, outer.key)).toEqual({ value: { default: "#eee" } });
        expect(colorOf(result, outer.children[0].key)).toEqual({ value: { default: "#111" } });
        expect(colorOf(result, outer.children[1].key)).toEqual({ value: { default: "#222" } });
      });

      test("errors and warnings do not stop the add, and the result lists them for each new node", async () => {
        const layout = call("add_element", {
          elementId: CONTAINER,
          parent: "root",
          children: [
            { elementId: CARD, settings: { title: "Hi", nope: 1 } },
            { elementId: CARD, settings: { customCss: "this { color: red !important; }", size: 99 } },
          ],
        });
        const { result, ask } = setup([tools(describing(CARD), layout), text("done")], [], CARD_ELEMENTS);

        await run(result);

        expect(layoutIn(result).children.map((child) => child.settings.title)).toEqual(["Hi", undefined]);
        const reply = resultOf(ask, layout.id);
        expect(reply.ok).toBe(true);
        expect(reply.problems).toEqual([expect.stringMatching(/^Card 2: nope/), expect.stringMatching(/^Card 3: size/)]);
        expect(reply.warnings).toEqual(["Card 3: customCss holds !important. The author does not want it: write the rule without it."]);
      });

      test("settings of a type that was not described are not applied, and the result says to describe it", async () => {
        const layout = call("add_element", {
          elementId: CONTAINER,
          parent: "root",
          children: [{ elementId: CARD, settings: { title: "Hi" } }],
        });
        const { result, ask } = setup([tools(layout), text("done")], [], CARD_ELEMENTS);

        await run(result);

        const added = layoutIn(result).children[0];
        expect(added.elementId).toBe(CARD);
        expect(added.settings.title).toBeUndefined();
        const reply = resultOf(ask, layout.id);
        expect(reply.ok).toBe(true);
        expect(reply.problems).toEqual([expect.stringContaining(`Call describe_element for ${CARD} first`)]);
        expect(reply.problems[0]).toMatch(/^Card 2: /);
      });

      test("a type that was described in an earlier round takes its settings", async () => {
        const layout = call("add_element", { elementId: CARD, parent: "root", settings: { title: "Hi" } });
        const { result, ask } = setup([tools(describing(CARD)), tools(layout), text("done")], [], CARD_ELEMENTS);

        await run(result);

        expect(layoutIn(result).settings.title).toBe("Hi");
        expect(resultOf(ask, layout.id).problems).toBeUndefined();
      });

      test("a describe_element call that fails does not count", async () => {
        const layout = call("add_element", { elementId: CARD, parent: "root", settings: { title: "Hi" } });
        const failed = call("describe_element", { elementId: "nope:nothing" });
        const { result, ask } = setup([tools(failed, layout), text("done")], [], CARD_ELEMENTS);

        await run(result);

        expect(layoutIn(result).settings.title).toBeUndefined();
        expect(resultOf(ask, layout.id).problems).toEqual([expect.stringContaining("Call describe_element")]);
      });

      test("a new chat forgets the described types", async () => {
        const layout = call("add_element", { elementId: CARD, parent: "root", settings: { title: "Hi" } });
        const { result, ask } = setup([tools(describing(CARD)), text("one"), tools(layout), text("two")], [], CARD_ELEMENTS);
        await run(result);
        act(() => result.current.assistant.clear());

        await run(result);

        expect(layoutIn(result).settings.title).toBeUndefined();
        expect(resultOf(ask, layout.id).problems).toEqual([expect.stringContaining("Call describe_element")]);
      });
    });

  describe("set_settings", () => {
    test("writes content, style and host keys of one flat object on desktop, as unsaved changes", async () => {
      const node = card();
      const set = setSettings({
        title: "New",
        titleTypography: { fontSize: 24 },
        backgroundColor: "#00f",
        customCss: "this { color: red; }",
      });

      const { result } = await runCalls([set], node);

      expect(stored(result, node, "title")).toBe("New");
      expect(desktop(result, node, "titleTypography")).toEqual({ value: { default: { fontSize: 24 } } });
      expect(desktop(result, node, "backgroundColor")).toEqual({ value: { default: "#00f" } });
      expect(result.current.builder.styles.nodes?.[node.key]).toEqual({ customCss: "this { color: red; }" });
    });

    test("customCss with !important is set, with a warning", async () => {
      const node = card();
      const set = setSettings({ customCss: "this { color: red !important; }" });

      const { result, ask } = await runCalls([set], node);

      expect(result.current.builder.styles.nodes?.[node.key]).toEqual({ customCss: "this { color: red !important; }" });
      expect(resultOf(ask, set.id).warnings).toEqual([expect.stringContaining("!important")]);
      expect(resultOf(ask, set.id).next).toContain("warnings");
    });

    test.each(["this { color: red ! important; }", "this { color: red !IMPORTANT; }"])(
      "%s is found with other spacing and case",
      async (css) => {
        const set = setSettings({ customCss: css });

        const { ask } = await runCalls([set], card());

        expect(resultOf(ask, set.id).warnings).toEqual([expect.stringContaining("!important")]);
      }
    );

    test("customCss without !important has no warning", async () => {
      const set = setSettings({ customCss: "this { color: red; }" });

      const { ask } = await runCalls([set], card());

      expect(resultOf(ask, set.id).warnings).toBeUndefined();
    });

    test("the chat line names each input by its label, with the mode of a suffix key", async () => {
      const node = card();
      const set = setSettings({ title: "New", titleTypography: { fontSize: 24 }, "backgroundColor:hover": "#00f", customCss: "" });
      const { result } = await runCalls([set], node);

      const line = result.current.assistant.lines.find((entry) => entry.kind === "applied");
      expect(line?.text).toBe("Set Title, Title, Color (hover), CSS on Card");
      expect(line?.setting).toBe("title");
    });

    test("writes on desktop while the panel shows another viewport", async () => {
      const node = card();
      const { result } = setup([tools(setSettings({ backgroundColor: "#00f" })), text("done")], [], CARD_ELEMENTS);
      act(() => result.current.builder.replaceTree([node]));
      act(() => result.current.builder.setActiveViewport("mobile"));

      await run(result);

      expect(desktop(result, node, "backgroundColor")).toEqual({ value: { default: "#00f" } });
      expect(result.current.builder.styles.viewports?.mobile).toBeUndefined();
    });

    test("a plain object merges into the stored object", async () => {
      const node = card();
      const styles: StyleMap = {
        viewports: { desktop: { [node.key]: { titleTypography: { value: { default: { fontSize: 32, color: "#111" } } } } } },
      };

      const { result } = await runCalls([setSettings({ titleTypography: { fontSize: 24 } })], node, styles);

      expect(desktop(result, node, "titleTypography")).toEqual({ value: { default: { fontSize: 24, color: "#111" } } });
    });

    test("an array replaces the stored array", async () => {
      const node = card({ links: [{ text: "a" }, { text: "b" }] });

      const { result } = await runCalls([setSettings({ links: [{ text: "c" }] })], node);

      expect(stored(result, node, "links")).toEqual([{ text: "c" }]);
    });

    test("null resets a key, and null on a part removes only that part", async () => {
      const node = card({ title: "Old" });
      const styles: StyleMap = {
        viewports: {
          desktop: {
            [node.key]: {
              titleTypography: { value: { default: { fontSize: 32, color: "#111" } } },
              backgroundColor: { value: { default: "#fff" } },
            },
          },
        },
      };

      const { result } = await runCalls(
        [setSettings({ title: null, backgroundColor: null, titleTypography: { fontSize: null } })],
        node,
        styles
      );

      expect(stored(result, node, "title")).toBeUndefined();
      expect(desktop(result, node, "backgroundColor")).toBeUndefined();
      expect(desktop(result, node, "titleTypography")).toEqual({ value: { default: { color: "#111" } } });
    });

    test("a value in the display form is an error that names the unit key", async () => {
      const set = setSettings({ titleTypography: { fontSize: "24px" } });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(resultOf(ask, set.id)).toEqual({
        ok: false,
        error: expect.stringContaining("fontSize is a number. Set the unit in fontSizeUnit (px, em, rem, %)."),
      });
      expect(desktop(result, node, "titleTypography")).toBeUndefined();
    });

    test("a part that is not a typography part gets the list of parts and the right form", async () => {
      const set = setSettings({ titleTypography: { typography: { fontSize: 24 } } });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      const reply = resultOf(ask, set.id);
      expect(reply.ok).toBe(false);
      expect(reply.error).toContain("typography is not a typography part.");
      expect(reply.error).toContain("The parts are: fontFamily, fontSize, fontWeight");
      expect(reply.error).toContain("fontSizeUnit");
      expect(reply.error).toContain('{ "fontSize": 24, "fontSizeUnit": "px", "color": "#111" }');
      expect(desktop(result, node, "titleTypography")).toBeUndefined();
    });

    test("a value that is not an option is an error that lists the options", async () => {
      const set = setSettings({ kind: "c" });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(resultOf(ask, set.id)).toEqual({ ok: false, error: "kind: Not one of the allowed options. The options are: a, b." });
      expect(stored(result, node, "kind")).toBeUndefined();
    });

    test("a size and a unit set all four sides of a dimensions value", async () => {
      const set = setSettings({ padding: { size: 20, unit: "px" } });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(resultOf(ask, set.id).ok).toBe(true);
      expect(desktop(result, node, "padding")).toEqual({
        value: { default: { top: 20, right: 20, bottom: 20, left: 20, unit: "px" } },
      });
    });

    test("a CSS length sets a length field, and all four sides of a dimensions field", async () => {
      const set = setSettings({ maxWidth: "24px", margin: "1.5rem", width: "auto" });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(resultOf(ask, set.id).ok).toBe(true);
      expect(desktop(result, node, "maxWidth")).toEqual({ value: { default: { size: 24, unit: "px" } } });
      expect(desktop(result, node, "margin")).toEqual({
        value: { default: { top: 1.5, right: 1.5, bottom: 1.5, left: 1.5, unit: "rem" } },
      });
      expect(desktop(result, node, "width")).toEqual({ value: { default: "auto" } });
    });

    test("a part that is not a side or the unit of a dimensions value is an error with the right form", async () => {
      const set = setSettings({ padding: { unit: "px", size: 80, top: 10 } });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      const reply = resultOf(ask, set.id);
      expect(reply.ok).toBe(false);
      expect(reply.error).toContain("size is not a part of padding.");
      expect(reply.error).toContain('{ "top": number, "right": number, "bottom": number, "left": number');
      expect(desktop(result, node, "padding")).toBeUndefined();
    });

    test("unknown keys share one problem that lists the keys once, names a near key and points to describe_advanced", async () => {
      const set = setSettings({ title: "Fine", paddingTop: { size: 80, unit: "px" }, paddingLeft: 60, nope: 1 });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(stored(result, node, "title")).toBe("Fine");
      const { problems } = resultOf(ask, set.id);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("paddingTop, paddingLeft, nope are not settings of Card 1.");
      expect(problems[0].match(/The keys of Card are/g)).toHaveLength(1);
      expect(problems[0]).toContain("Did you mean padding for paddingTop and paddingLeft? padding takes");
      expect(problems[0]).toContain("describe_advanced");
    });

    test("good keys apply, and each bad or unknown key gets its own error", async () => {
      const set = setSettings({ title: "Fine", size: 99, nope: 1, secret: "x" });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(stored(result, node, "title")).toBe("Fine");
      expect(stored(result, node, "size")).toBeUndefined();
      expect(stored(result, node, "secret")).toBeUndefined();
      const reply = resultOf(ask, set.id);
      expect(reply.ok).toBe(true);
      expect(reply.problems).toEqual([
        expect.stringContaining("size"),
        expect.stringContaining("nope"),
        expect.stringContaining("secret"),
      ]);
    });

    test("a field whose condition fails still gets its value, with a warning", async () => {
      const set = setSettings({ backgroundGradient: { angle: 90 }, backgroundColor: "#fff" });
      const node = card();

      const { result, ask } = await runCalls([set], node);

      expect(desktop(result, node, "backgroundGradient")).toBeDefined();
      expect(resultOf(ask, set.id).warnings).toEqual([
        expect.stringContaining("backgroundGradient shows only when backgroundType = gradient."),
      ]);
    });

    test("no warning when the call sets the key of the condition too", async () => {
      const set = setSettings({ backgroundType: "gradient", backgroundGradient: { angle: 90 } });

      const { ask } = await runCalls([set], card());

      expect(resultOf(ask, set.id).warnings).toBeUndefined();
    });

    test("a rich text field takes HTML, cleans it and stores the tree", async () => {
      const set = setSettings({ body: '<p onclick="x()">Hi <b>there</b><script>bad()</script></p>' });
      const node = card();

      const { result } = await runCalls([set], node);

      expect(stored(result, node, "body")).toEqual([{ tag: "p", children: ["Hi ", { tag: "strong", children: ["there"] }] }]);
    });

    test("two calls in one round both apply to the same node", async () => {
      const node = card();

      const { result } = await runCalls(
        [setSettings({ titleTypography: { fontSize: 24 } }), setSettings({ titleTypography: { color: "#111" } })],
        node
      );

      expect(desktop(result, node, "titleTypography")).toEqual({ value: { default: { fontSize: 24, color: "#111" } } });
    });
  });
});

describe("media", () => {
  const PHOTO = "widgets:photo";
  const PHOTO_ELEMENTS = [
    ...ELEMENTS,
    element(PHOTO, {
      label: "Photo",
      settings: [
        { key: "title", type: "text", label: "Title" },
        { key: "image", type: "filepicker", label: "Image", mediaTypes: ["image/webp", "image/png"] },
        { key: "pictures", type: "gallery", label: "Pictures", mediaTypes: ["image/webp"] },
      ],
    } as Partial<SerializedPageElement>),
  ];

  const pickedFile = (mediaId: number, mimeType = "image/webp", alt: string | null = null) => ({
    mediaId,
    filename: `file-${mediaId}.webp`,
    mimeType,
    size: 1,
    alt,
    sizes: { full: { key: `k${mediaId}` } },
  });
  const files: Record<number, ReturnType<typeof pickedFile>> = {
    5: pickedFile(5, "image/webp", "A loaf"),
    6: pickedFile(6),
    7: pickedFile(7, "video/mp4"),
  };

  beforeEach(() => {
    mediaActions.pickMedia.mockReset().mockImplementation(async (id: number) => files[id]);
    mediaActions.pickManyMedia
      .mockReset()
      .mockImplementation(async (ids: number[]) => ids.map((id) => files[id]).filter(Boolean));
  });

  const pick = (multiple?: boolean) => call("pick_media", multiple === undefined ? {} : { multiple });
  const setValues = (values: Record<string, unknown>) => call("set_settings", { node: "n1", values });

  function start(script: Script) {
    const hook = setup(script, [], PHOTO_ELEMENTS);
    act(() => hook.result.current.builder.replaceTree([newNode(PHOTO)]));
    return hook;
  }
  const settingOf = (result: Hook, key: string) => result.current.builder.tree[0].settings[key];

  async function answer(result: Hook, picked: (typeof files)[number][] | undefined) {
    await waitFor(() => expect(result.current.assistant.pickRequest).toBeDefined());
    act(() => {
      const request = result.current.assistant.pickRequest!;
      if (picked) request.pick(picked);
      else request.close();
    });
  }

  describe("pick_media", () => {
    test("opens the picker, and the model gets aliases, types and alt text", async () => {
      const call1 = pick();
      const { result, ask } = start([tools(call1), text("done")]);

      const done = run(result);
      await answer(result, [files[5], files[6]]);
      await done;

      expect(resultOf(ask, call1.id)).toEqual({
        ok: true,
        result: [
          { media: "m1", type: "image/webp", alt: "A loaf" },
          { media: "m2", type: "image/webp", alt: "" },
        ],
      });
      expect(result.current.assistant.pickRequest).toBeUndefined();
    });

    test("asks for one file unless multiple is true", async () => {
      const { result } = start([tools(pick()), tools(pick(true)), text("done")]);

      const done = run(result);
      await waitFor(() => expect(result.current.assistant.pickRequest?.multiple).toBe(false));
      await answer(result, [files[5]]);
      await waitFor(() => expect(result.current.assistant.pickRequest?.multiple).toBe(true));
      await answer(result, undefined);
      await done;
    });

    test("closing the picker gives a note, and the run goes on", async () => {
      const call1 = pick();
      const { result, ask } = start([tools(call1), text("done")]);

      const done = run(result);
      await answer(result, undefined);
      await done;

      expect(resultOf(ask, call1.id)).toEqual({ ok: true, result: "The user closed the picker." });
      expect(result.current.assistant.lines.at(-1)).toMatchObject({ kind: "assistant", text: "done" });
    });

    test("Stop closes the picker and stops the loop", async () => {
      const { result, ask } = start([tools(pick()), text("never")]);

      const done = run(result);
      await waitFor(() => expect(result.current.assistant.pickRequest).toBeDefined());
      act(() => result.current.assistant.stop());
      await done;

      expect(result.current.assistant.pickRequest).toBeUndefined();
      expect(ask).toHaveBeenCalledTimes(1);
      expect(result.current.assistant.running).toBe(false);
    });
  });

  describe("media aliases in settings", () => {
    test("a file picker takes an alias, and a gallery a list, as the stored picked media", async () => {
      const set = setValues({ image: "m1", pictures: ["m2", "m1"] });
      const { result } = start([tools(pick(true)), tools(set), text("done")]);

      const done = run(result);
      await answer(result, [files[5], files[6]]);
      await done;

      expect(settingOf(result, "image")).toEqual(files[5]);
      expect(settingOf(result, "pictures")).toEqual([files[6], files[5]]);
    });

    test("an alias stays the same for the whole conversation", async () => {
      const first = pick();
      const second = pick();
      const { result, ask } = start([tools(first), tools(second), text("done")]);

      const done = run(result);
      await answer(result, [files[5]]);
      await answer(result, [files[6], files[5]]);
      await done;

      expect(resultOf(ask, second.id).result.map((entry: { media: string }) => entry.media)).toEqual(["m2", "m1"]);
    });

    test("Clear resets the aliases", async () => {
      const set = setValues({ image: "m1" });
      const { result, ask } = start([tools(pick()), text("done"), tools(set), text("ok")]);
      const done = run(result);
      await answer(result, [files[5]]);
      await done;

      act(() => result.current.assistant.clear());
      await run(result, "again");

      expect(resultOf(ask, set.id)).toEqual({ ok: false, error: expect.stringContaining("Unknown media m1.") });
      expect(settingOf(result, "image")).toBeUndefined();
    });

    test("an unknown alias is an error for its key, and the other keys still apply", async () => {
      const set = setValues({ title: "Hi", image: "m9" });
      const { result, ask } = start([tools(set), text("done")]);

      await run(result);

      expect(settingOf(result, "title")).toBe("Hi");
      expect(resultOf(ask, set.id).problems).toEqual([expect.stringContaining("Unknown media m9.")]);
    });

    test("a media field rejects a suffix, and the keys without one still apply", async () => {
      const set = setValues({ image: "m1", "image:hover": "m1", "pictures:dark": ["m1"] });
      const { result, ask } = start([tools(pick()), tools(set), text("done")]);

      const done = run(result);
      await answer(result, [files[6]]);
      await done;

      expect(settingOf(result, "image")).toEqual(files[6]);
      expect(settingOf(result, "pictures")).toBeUndefined();
      expect(resultOf(ask, set.id).problems).toEqual([
        "image has no hover value, so image:hover is not set.",
        "pictures has no dark value, so pictures:dark is not set.",
      ]);
    });

    test("a media type that the field does not allow is an error", async () => {
      const set = setValues({ image: "m1", pictures: ["m1"] });
      const { result, ask } = start([tools(pick()), tools(set), text("done")]);

      const done = run(result);
      await answer(result, [files[7]]);
      await done;

      expect(settingOf(result, "image")).toBeUndefined();
      const reply = resultOf(ask, set.id);
      expect(reply.ok).toBe(false);
      expect(reply.error).toContain("video/mp4");
    });

    test("get_settings shows a file as an alias and a gallery as a list, and gives a new file an alias", async () => {
      const read = call("get_settings", { node: "n1" });
      const node = { ...newNode(PHOTO), settings: { image: files[5], pictures: [files[6], files[5]] } };
      const { result, ask } = setup([tools(read), text("done")], [], PHOTO_ELEMENTS);
      act(() => result.current.builder.replaceTree([node]));

      await run(result);

      expect(resultOf(ask, read.id).result.content).toEqual({ image: "m1", pictures: ["m2", "m1"] });
    });

    test("get_settings shows an Advanced file, such as the background image, as an alias", async () => {
      const set = setValues({ backgroundType: "image", backgroundImage: "m1" });
      const read = call("get_settings", { node: "n1" });
      const { result, ask } = start([tools(pick()), tools(set), tools(read), text("done")]);

      const done = run(result);
      await answer(result, [files[5]]);
      await done;

      expect(resultOf(ask, read.id).result.advanced.desktop.backgroundImage).toBe("m1");
    });

    test("a change that hides a field with a value gives a warning that names the field", async () => {
      const first = setValues({ backgroundType: "image", backgroundImage: "m1" });
      const second = setValues({ backgroundType: "gradient" });
      const { result, ask } = start([tools(pick()), tools(first), tools(second), text("done")]);

      const done = run(result);
      await answer(result, [files[5]]);
      await done;

      expect(resultOf(ask, first.id).warnings).toBeUndefined();
      expect(resultOf(ask, second.id).warnings).toEqual([
        expect.stringContaining("This change hides backgroundImage, which is set."),
      ]);
    });

    test("a result with warnings only does not tell the model that the change is done", async () => {
      const set = setValues({ customCss: "this { color: red !important; }" });
      const { result, ask } = start([tools(set), text("done")]);

      await run(result);

      expect(resultOf(ask, set.id).next).toContain("with warnings");
    });

    test("a result with problems does not tell the model that the change is done", async () => {
      const set = setValues({ title: "Hi", image: "m9" });
      const { result, ask } = start([tools(set), text("done")]);

      await run(result);

      expect(resultOf(ask, set.id).next).toContain("partly successful");
    });
  });

  describe("generate_image", () => {
    const generate = (args: Record<string, unknown> = {}) =>
      call("generate_image", { prompt: "a bakery", alt: "A bakery", ...args });
    const ready = (image = "B64") => ({ ok: true as const, image });

    beforeEach(() => {
      imageServer.generateImage.mockReset().mockResolvedValue(ready());
      imageUpload.uploadImage.mockReset().mockResolvedValue(files[6]);
    });

    const review = (result: Hook) => result.current.assistant.imageReview;
    const waitReady = (result: Hook, image: string) =>
      waitFor(() => expect(review(result)).toEqual({ status: "ready", image }));

    test("shows a generating state while the server works, then the image", async () => {
      let finish: (value: ReturnType<typeof ready>) => void = () => {};
      imageServer.generateImage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const { result } = start([tools(generate({ size: "768x1280" })), text("done")]);

      const done = run(result);
      await waitFor(() => expect(review(result)).toEqual({ status: "generating" }));
      expect(imageServer.generateImage).toHaveBeenCalledWith(page, "a bakery", "768x1280");
      finish(ready());
      await waitReady(result, "B64");
      act(() => result.current.assistant.discardImage());
      await done;
    });

    test("Use uploads the image with the alt text, and the model gets the media alias", async () => {
      const gen = generate();
      const { result, ask } = start([tools(gen), text("done")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => void result.current.assistant.acceptImage());
      await done;

      expect(imageUpload.uploadImage).toHaveBeenCalledWith("B64", "A bakery");
      expect(resultOf(ask, gen.id)).toEqual({ ok: true, result: { media: "m1" } });
      expect(review(result)).toBeUndefined();
    });

    test("the model can put the used image into a field with its alias", async () => {
      const set = setValues({ image: "m1" });
      const { result } = start([tools(generate()), tools(set), text("done")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => void result.current.assistant.acceptImage());
      await done;

      expect(settingOf(result, "image")).toEqual(files[6]);
    });

    test("a failed upload is an error result", async () => {
      imageUpload.uploadImage.mockRejectedValue(new Error("Upload failed (500)."));
      const gen = generate();
      const { result, ask } = start([tools(gen), text("done")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => void result.current.assistant.acceptImage());
      await done;

      expect(resultOf(ask, gen.id)).toEqual({ ok: false, error: "Upload failed (500)." });
    });

    test("Try again sends the same prompt again and the new image replaces the old one", async () => {
      imageServer.generateImage.mockResolvedValueOnce(ready("ONE")).mockResolvedValueOnce(ready("TWO"));
      const { result } = start([tools(generate()), text("done")]);

      const done = run(result);
      await waitReady(result, "ONE");
      act(() => result.current.assistant.tryAgain());
      await waitReady(result, "TWO");
      expect(imageServer.generateImage).toHaveBeenCalledTimes(2);
      expect(imageServer.generateImage).toHaveBeenLastCalledWith(page, "a bakery", undefined);
      act(() => result.current.assistant.discardImage());
      await done;
    });

    test("Discard without a reason gives the rejection", async () => {
      const gen = generate();
      const { result, ask } = start([tools(gen), text("done")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => result.current.assistant.discardImage());
      await done;

      expect(resultOf(ask, gen.id)).toEqual({ ok: true, result: "The user rejected the image." });
      expect(imageUpload.uploadImage).not.toHaveBeenCalled();
    });

    test("Discard with a reason adds it to the result", async () => {
      const gen = generate();
      const { result, ask } = start([tools(gen), text("done")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => result.current.assistant.discardImage("too dark"));
      await done;

      expect(resultOf(ask, gen.id).result).toBe("The user rejected the image. Reason: too dark");
    });

    test("a server failure is an error result", async () => {
      imageServer.generateImage.mockResolvedValue({ ok: false, error: "The image server is not reachable (status 502)." });
      const gen = generate();
      const { result, ask } = start([tools(gen), text("done")]);

      await run(result);

      expect(resultOf(ask, gen.id)).toEqual({ ok: false, error: "The image server is not reachable (status 502)." });
      expect(review(result)).toBeUndefined();
    });

    test("Stop during the wait for the server discards the image and stops the loop", async () => {
      imageServer.generateImage.mockReturnValue(new Promise(() => {}));
      const { result, ask } = start([tools(generate()), text("never")]);

      const done = run(result);
      await waitFor(() => expect(review(result)).toEqual({ status: "generating" }));
      act(() => result.current.assistant.stop());
      await done;

      expect(review(result)).toBeUndefined();
      expect(ask).toHaveBeenCalledTimes(1);
    });

    test("Stop while the author looks at the image discards it and stops the loop", async () => {
      const { result, ask } = start([tools(generate()), text("never")]);

      const done = run(result);
      await waitReady(result, "B64");
      act(() => result.current.assistant.stop());
      await done;

      expect(review(result)).toBeUndefined();
      expect(imageUpload.uploadImage).not.toHaveBeenCalled();
      expect(ask).toHaveBeenCalledTimes(1);
    });
  });
});

describe("elements that the role cannot place or edit", () => {
  const blocked = ["plain"];
  const BLOCKED_ELEMENTS = [...ELEMENTS, element("plain", { label: "Plain", settings: [] })];

  test("the catalog leaves a blocked element out while the outline still shows its node", async () => {
    const { result, ask } = setup([text("ok")], [newNode(CONTAINER, [newNode("plain")])], ELEMENTS, blocked);

    await run(result);

    const told = ask.mock.calls[0][2];
    expect(told.catalog.map((entry) => entry.id)).not.toContain("plain");
    expect(told.outline[0].children[0].elementId).toBe("plain");
  });

  test("add_element refuses a blocked element", async () => {
    const adding = add("plain", "root");
    const { result, ask } = setup([tools(adding), text("done")], [], BLOCKED_ELEMENTS, blocked);

    await run(result);

    expect(resultOf(ask, adding.id)).toMatchObject({ ok: false });
    expect(resultOf(ask, adding.id).error).toContain("role");
    expect(result.current.builder.tree).toHaveLength(0);
  });

  test("add_columns refuses when the role cannot place a container", async () => {
    const making = call("add_columns", { widths: [50, 50], parent: "root" });
    const { result, ask } = setup([tools(making), text("done")], [], ELEMENTS, [CONTAINER]);

    await run(result);

    expect(resultOf(ask, making.id)).toMatchObject({ ok: false });
    expect(result.current.builder.tree).toHaveLength(0);
  });

  test("add_element leaves a blocked child of the spec out", async () => {
    const adding = call("add_element", { elementId: CONTAINER, parent: "root", children: [{ elementId: "plain" }] });
    const { result } = setup([tools(adding), text("done")], [], BLOCKED_ELEMENTS, blocked);

    await run(result);

    expect(shape(result.current.builder.tree)).toEqual([CONTAINER]);
  });

  test("add_element refuses an element whose starting child is blocked", async () => {
    const seeded = [...ELEMENTS, element("seeded", { label: "Seeded", initialChild: "plain" })];
    const adding = add("seeded", "root");
    const { result, ask } = setup([tools(adding), text("done")], [], seeded, blocked);

    await run(result);

    expect(resultOf(ask, adding.id)).toMatchObject({ ok: false });
    expect(result.current.builder.tree).toHaveLength(0);
  });

  test("set_settings and duplicate_element refuse a blocked node", async () => {
    const node = newNode("plain");
    const styling = call("set_settings", { node: "n1", values: { backgroundColor: "#00f" } });
    const copying = duplicate("n1");
    const { result, ask } = setup([tools(styling, copying), text("done")], [node], BLOCKED_ELEMENTS, blocked);

    await run(result);

    expect(resultOf(ask, styling.id, 1)).toMatchObject({ ok: false });
    expect(resultOf(ask, copying.id, 1)).toMatchObject({ ok: false });
    expect(result.current.builder.tree).toHaveLength(1);
    expect(result.current.builder.styles).toEqual({});
  });

  test("move_element and remove_element still work on a blocked node", async () => {
    const node = newNode("plain");
    const target = newNode(CONTAINER);
    const moving = move("n1", "n2");
    const { result, ask } = setup([tools(moving), tools(remove("n1")), text("done")], [node, target], BLOCKED_ELEMENTS, blocked);

    await run(result);

    expect(resultOf(ask, moving.id, 1)).toMatchObject({ ok: true });
    expect(shape(result.current.builder.tree)).toEqual([CONTAINER]);
  });
});
