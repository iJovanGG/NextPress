import type { AssistantContext } from "NextPress/page-builder/assistant/types";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const guards = vi.hoisted(() => ({
  edit: vi.fn(),
  create: vi.fn(),
  find: vi.fn(),
  use: vi.fn(),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserEditPage: guards.edit,
  canCurrentUserCreatePageOfType: guards.create,
}));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserUseBuilderAssistant: guards.use }));
vi.mock("NextPress/db/queries/pages", () => ({ findPageById: guards.find }));
const jar = vi.hoisted(() => ({ cookie: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (jar.cookie === undefined ? undefined : { value: jar.cookie }) }),
}));

const { askAssistant, generateImage } = await import("NextPress/page-builder/assistantActions");
const { encodeAssistantChoice } = await import("NextPress/page-builder/assistant/assistantChoice");

const fetchMock = vi.fn();

function gatewayReplies(message: Record<string, unknown>) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message }] })));
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("AI_BASE_URL", "http://gateway.test/v1/");
  vi.stubEnv("AI_MODEL", "test-model");
  guards.use.mockResolvedValue(true);
  guards.edit.mockResolvedValue({ canPublish: false });
  guards.create.mockResolvedValue({ canPublish: false, authorId: "u1" });
  guards.find.mockResolvedValue({ id: 7, pageType: "page", authorId: "u1", status: "draft" });
});

afterEach(() => {
  jar.cookie = undefined;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const stored = { id: 7, pageType: "page" };
const draft = { pageType: "page" };
const hello = [{ role: "user" as const, content: "hello" }];
const context = {
  outline: [
    {
      alias: "n1",
      elementId: "core:container",
      label: "Container",
      holds: "holds any element, not core:container",
      children: [{ alias: "n2", elementId: "core:heading", label: "Heading", holds: "no children", children: [] }],
    },
  ],
  catalog: [{ id: "core:container", label: "Container", hasChildren: true, childrenType: "*" }],
  selected: "n2",
  view: { viewport: "tablet", dark: true },
};

describe("the permission check", () => {
  test("without the assistant capability, the request is refused before the page is looked at", async () => {
    guards.use.mockResolvedValue(false);

    const reply = await askAssistant(stored, hello, context);

    expect(reply).toEqual({ kind: "error", error: "You cannot use the assistant on this page." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(guards.edit).not.toHaveBeenCalled();
  });

  test("a stored page needs permission to edit it", async () => {
    guards.edit.mockResolvedValue(undefined);

    const reply = await askAssistant(stored, hello, context);

    expect(reply.kind).toBe("error");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(guards.edit).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
  });

  test("a stored page that does not exist is refused", async () => {
    guards.find.mockResolvedValue(undefined);
    guards.edit.mockResolvedValue(undefined);

    expect((await askAssistant(stored, hello, context)).kind).toBe("error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a new page needs permission to create a page of its type", async () => {
    guards.create.mockResolvedValue(undefined);

    expect((await askAssistant(draft, hello, context)).kind).toBe("error");
    expect(guards.create).toHaveBeenCalledWith("page");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("images in a user message", () => {
  const dataUrl = "data:image/jpeg;base64,AAAA";

  beforeEach(() => {
    gatewayReplies({ role: "assistant", content: "ok" });
  });

  const sentMessages = () => JSON.parse(fetchMock.mock.calls[0][1].body).messages.slice(1);

  test("goes out as a content array with a text part and one image part for each image", async () => {
    await askAssistant(stored, [{ role: "user", content: "build this", images: [dataUrl, dataUrl] }], context);

    expect(sentMessages()).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "build this" },
          { type: "image_url", image_url: { url: dataUrl } },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ]);
  });

  test("has no text part when the message has no text", async () => {
    await askAssistant(stored, [{ role: "user", content: "", images: [dataUrl] }], context);

    expect(sentMessages()[0].content).toEqual([{ type: "image_url", image_url: { url: dataUrl } }]);
  });

  test("keeps the plain string form for a message without images", async () => {
    await askAssistant(stored, [{ role: "user", content: "hello" }], context);

    expect(sentMessages()).toEqual([{ role: "user", content: "hello" }]);
  });

  test.each([
    ["a link to a server", ["https://example.com/a.jpg"]],
    ["a data URL that is not a JPEG", ["data:image/svg+xml;base64,AAAA"]],
    ["more than 4 images", Array(5).fill(dataUrl)],
  ])("is refused for %s", async (_name, images) => {
    const reply = await askAssistant(stored, [{ role: "user", content: "x", images }], context);

    expect(reply.kind).toBe("error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("always offers the capture and the result check", async () => {
    await askAssistant(stored, hello, context);

    const names = JSON.parse(fetchMock.mock.calls[0][1].body).tools.map((tool: { function: { name: string } }) => tool.function.name);
    expect(names).toEqual(expect.arrayContaining(["capture_canvas", "confirm_result", "ask_author"]));
  });

  test("sends a capture message like a user message with images", async () => {
    await askAssistant(stored, [{ role: "user", content: "Capture of the page.", images: [dataUrl], capture: true }], context);

    expect(sentMessages()).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Capture of the page." },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ]);
  });

  test("always adds the image rules and the capture rules to the system prompt, without the image env vars", async () => {
    await askAssistant(stored, hello, context);

    const system = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
    expect(system).toContain("An image without text");
    expect(system).toContain("capture_canvas gives you images of the page");
    expect(system).toContain("call confirm_result before your final answer");
  });

  test("never names generate_image in the system prompt, also with the image env vars", async () => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");

    await askAssistant(stored, hello, context);

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content).not.toContain("generate_image");
  });
});

describe("the configuration", () => {
  test.each(["AI_BASE_URL", "AI_MODEL"])("a missing %s refuses the request", async (name) => {
    vi.stubEnv(name, "");

    expect((await askAssistant(stored, hello, context)).kind).toBe("error");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the model choice", () => {
  async function sentModel() {
    gatewayReplies({ role: "assistant", content: "ok" });
    await askAssistant(stored, hello, context);
    return JSON.parse(fetchMock.mock.calls[0][1].body).model;
  }

  beforeEach(() => vi.stubEnv("AI_MODELS", "fast, smart"));

  test("without a cookie, the call uses AI_MODEL", async () => {
    expect(await sentModel()).toBe("test-model");
  });

  test("a chosen model from AI_MODELS goes into the call", async () => {
    jar.cookie = encodeAssistantChoice({ model: "smart" });

    expect(await sentModel()).toBe("smart");
  });

  test("AI_MODEL is a choice even when AI_MODELS does not list it", async () => {
    jar.cookie = encodeAssistantChoice({ model: "test-model" });

    expect(await sentModel()).toBe("test-model");
  });

  test("a model that is not in the list gives AI_MODEL", async () => {
    jar.cookie = encodeAssistantChoice({ model: "expensive" });

    expect(await sentModel()).toBe("test-model");
  });

  test("without AI_MODELS, only AI_MODEL is a choice", async () => {
    vi.stubEnv("AI_MODELS", "");
    jar.cookie = encodeAssistantChoice({ model: "smart" });

    expect(await sentModel()).toBe("test-model");
  });

  test("a cookie that is not readable gives AI_MODEL", async () => {
    jar.cookie = "%7Bnot json";

    expect(await sentModel()).toBe("test-model");
  });
});

describe("the effort choice", () => {
  async function sentBody() {
    gatewayReplies({ role: "assistant", content: "ok" });
    await askAssistant(stored, hello, context);
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }

  beforeEach(() => {
    vi.stubEnv("AI_REASONING_EFFORTS", "low, high");
    vi.stubEnv("AI_REASONING_EFFORT", "none");
  });

  test("without a cookie, the call uses AI_REASONING_EFFORT", async () => {
    expect((await sentBody()).reasoning_effort).toBe("none");
  });

  test("a chosen effort from AI_REASONING_EFFORTS goes into the call", async () => {
    jar.cookie = encodeAssistantChoice({ effort: "high" });

    expect((await sentBody()).reasoning_effort).toBe("high");
  });

  test("AI_REASONING_EFFORT is a choice even when the list does not hold it", async () => {
    jar.cookie = encodeAssistantChoice({ effort: "none" });

    expect((await sentBody()).reasoning_effort).toBe("none");
  });

  test("the Default entry sends no reasoning effort", async () => {
    jar.cookie = encodeAssistantChoice({ effort: "" });

    expect(await sentBody()).not.toHaveProperty("reasoning_effort");
  });

  test("an effort that is not in the list gives AI_REASONING_EFFORT", async () => {
    jar.cookie = encodeAssistantChoice({ effort: "max" });

    expect((await sentBody()).reasoning_effort).toBe("none");
  });

  test("without a list and a default, a chosen effort sends no reasoning effort", async () => {
    vi.stubEnv("AI_REASONING_EFFORTS", "");
    vi.stubEnv("AI_REASONING_EFFORT", "");
    jar.cookie = encodeAssistantChoice({ effort: "high" });

    expect(await sentBody()).not.toHaveProperty("reasoning_effort");
  });

  test("the model and the effort come from the same choice", async () => {
    vi.stubEnv("AI_MODELS", "fast, smart");
    jar.cookie = encodeAssistantChoice({ model: "smart", effort: "low" });

    const body = await sentBody();
    expect(body.model).toBe("smart");
    expect(body.reasoning_effort).toBe("low");
  });
});

describe("the gateway call", () => {
  test("returns the prompt tokens of the reply, when the gateway reports them", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "Hi" } }], usage: { prompt_tokens: 1234 } })
      )
    );

    expect(await askAssistant(stored, hello, context)).toEqual({ kind: "text", text: "Hi", promptTokens: 1234 });
  });

  test("returns the completion tokens of the reply too", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "Hi" } }],
          usage: { prompt_tokens: 1234, completion_tokens: 56 },
        })
      )
    );

    expect(await askAssistant(stored, hello, context)).toEqual({
      kind: "text",
      text: "Hi",
      promptTokens: 1234,
      completionTokens: 56,
    });
  });

  test("sends the model and the conversation to chat/completions and returns the text", async () => {
    gatewayReplies({ role: "assistant", content: "Hi there" });
    const conversation = [
      { role: "user" as const, content: "hello" },
      { role: "assistant" as const, content: "Hi" },
      { role: "user" as const, content: "and now?" },
    ];

    const reply = await askAssistant(stored, conversation, context);

    expect(reply).toEqual({ kind: "text", text: "Hi there" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://gateway.test/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("test-model");
    expect(body.stream).toBe(false);
    expect(body.messages.slice(1)).toEqual(conversation);
    expect(body.messages[0].role).toBe("system");
  });

  test("sends the tools, the outline, the catalog and the selected alias to the model", async () => {
    gatewayReplies({ role: "assistant", content: "ok" });

    await askAssistant(stored, hello, context);

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.tools.map((tool: { function: { name: string } }) => tool.function.name)).toContain("add_element");
    const system = body.messages[0].content;
    expect(system).toContain('n1 core:container "Container" (1 of 1) [holds any element, not core:container]');
    expect(system).toContain('  n2 core:heading "Heading" (1 of 1) [no children]');
    expect(system).toContain('"id":"core:container"');
    expect(system).toContain("selected: n2");
  });

  test("sends earlier tool calls and tool results in the wire format", async () => {
    gatewayReplies({ role: "assistant", content: "ok" });
    const call = { id: "c1", name: "add_element", arguments: { elementId: "core:heading", parent: "n1" } };

    await askAssistant(
      stored,
      [
        { role: "user", content: "add" },
        { role: "assistant", content: "", toolCalls: [call] },
        { role: "tool", toolCallId: "c1", content: '{"ok":true}' },
      ],
      context
    );

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages.slice(2)).toEqual([
      {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            id: "c1",
            type: "function",
            function: { name: "add_element", arguments: JSON.stringify(call.arguments) },
          },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: '{"ok":true}' },
    ]);
  });

  test("turns tool calls of the model into calls with parsed arguments", async () => {
    gatewayReplies({
      role: "assistant",
      content: "",
      tool_calls: [
        { id: "a", type: "function", function: { name: "add_element", arguments: '{"elementId":"x","parent":null}' } },
        { id: "b", type: "function", function: { name: "add_element", arguments: "not json" } },
        { type: "function", function: { name: "remove_element", arguments: { node: "n1" } } },
      ],
    });

    expect(await askAssistant(stored, hello, context)).toEqual({
      kind: "tools",
      calls: [
        { id: "a", name: "add_element", arguments: { elementId: "x", parent: null } },
        { id: "b", name: "add_element", arguments: {}, argumentError: "The arguments are not valid JSON." },
        { id: "call_2", name: "remove_element", arguments: { node: "n1" } },
      ],
    });
  });

  test("sends the key as a Bearer token and the reasoning effort when they are set", async () => {
    vi.stubEnv("AI_API_KEY", "secret");
    vi.stubEnv("AI_REASONING_EFFORT", "none");
    gatewayReplies({ role: "assistant", content: "ok" });

    await askAssistant(stored, hello, context);

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer secret");
    expect(JSON.parse(init.body).reasoning_effort).toBe("none");
  });

  test("sends no key and no reasoning effort when they are not set", async () => {
    gatewayReplies({ role: "assistant", content: "ok" });

    await askAssistant(stored, hello, context);

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).not.toHaveProperty("reasoning_effort");
  });

  test("sends the provider data of a tool call back with the call", async () => {
    const extra = { google: { thought_signature: "sig" } };
    gatewayReplies({
      role: "assistant",
      tool_calls: [
        { id: "a", extra_content: extra, function: { name: "remove_element", arguments: '{"node":"n1"}' } },
      ],
    });
    const reply = await askAssistant(stored, hello, context);
    if (reply.kind !== "tools") throw new Error("expected tool calls");

    gatewayReplies({ role: "assistant", content: "ok" });
    await askAssistant(stored, [...hello, { role: "assistant", content: "", toolCalls: reply.calls }], context);

    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.messages[2].tool_calls[0].extra_content).toEqual(extra);
  });

  test("drops reasoning that the model wrote before </think>", async () => {
    gatewayReplies({ role: "assistant", content: "Let me think.\n</think>\n\nThe task is done." });

    expect(await askAssistant(stored, hello, context)).toEqual({ kind: "text", text: "The task is done." });
  });

  test.each([
    ["a network failure", () => fetchMock.mockRejectedValue(new Error("down"))],
    ["a body that is not JSON", () => fetchMock.mockResolvedValue(new Response("<html>"))],
  ])("%s gives the not-reachable error", async (_name, arrange) => {
    arrange();

    expect(await askAssistant(stored, hello, context)).toEqual({
      kind: "error",
      error: "The assistant is not reachable.",
    });
  });

  test("a non-2xx status gives the status in the error", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 502 }));

    expect(await askAssistant(stored, hello, context)).toEqual({
      kind: "error",
      error: "The assistant is not reachable (status 502).",
    });
  });

  test("status 429 says that the quota is used up", async () => {
    fetchMock.mockResolvedValue(new Response("slow down", { status: 429 }));

    expect(await askAssistant(stored, hello, context)).toEqual({
      kind: "error",
      error: "The model's quota is used up. Wait, then press Retry.",
    });
  });
});

describe("the prompt and the tools", () => {
  async function sent(withContext: AssistantContext = context) {
    gatewayReplies({ role: "assistant", content: "ok" });
    await askAssistant(stored, hello, withContext);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    return {
      system: body.messages[0].content as string,
      tools: body.tools as { function: { name: string; parameters: { required: string[]; properties: Record<string, { type?: string; enum?: string[] }> } } }[],
    };
  }

  test("lists each Advanced group with its keys only", async () => {
    const { system } = await sent();

    expect(system).toContain("spacing: padding, margin");
    expect(system).toMatch(/customCss: customCss/);
    expect(system).toMatch(/border: borderStyle, borderWidth, borderColor/);
    expect(system).not.toContain("Padding");
  });

  test("tells the model the tree rules and the follow-up rule", async () => {
    const { system } = await sent();

    expect(system).toContain("A container inside a row container is a column.");
    expect(system).toContain('"The 2nd container" with no parent named means the 2nd container at the root.');
    expect(system).toContain("change nothing and ask the author with ask_author");
  });

  test("tells the model to prefer style settings, and the rules of customCss", async () => {
    const { system } = await sent();

    expect(system).toContain("Use customCss only when no input can do it.");
    expect(system).toContain("Each selector in customCss starts with this.");
    expect(system).toContain("@media inside the CSS");
    expect(system).toContain("Read the current CSS with get_settings first, and keep the existing rules.");
  });

  test("explains viewports, dark mode and hover", async () => {
    const { system } = await sent();

    expect(system).toContain("Viewports, from wide to narrow: desktop, notebook (≤1366px), tablet (≤1024px), mobile (≤767px).");
    expect(system).toContain("Set desktop first.");
    expect(system).toContain('a separate dark value, with the suffix ":dark"');
    expect(system).toContain("Without a dark value, the light value applies in dark mode.");
    expect(system).toContain('Use the suffix ":hover", or ":darkHover" for dark mode.');
    expect(system).toContain('To animate the change, set "transition".');
  });

  test("names the viewport and the color scheme that the canvas shows", async () => {
    const { system } = await sent();

    expect(system).toContain("The canvas shows the tablet viewport in dark mode.");
  });

  test("set_settings takes a viewport enum, and add_element takes settings", async () => {
    const { tools } = await sent();
    const properties = (name: string) => tools.find((tool) => tool.function.name === name)?.function.parameters.properties;

    expect(properties("set_settings")?.viewport.enum).toEqual(["desktop", "notebook", "tablet", "mobile"]);
    expect(properties("add_element")?.settings.type).toBe("object");
  });

  test("offers get_settings and set_settings with their required arguments", async () => {
    const { tools } = await sent();
    const required = (name: string) => tools.find((tool) => tool.function.name === name)?.function.parameters.required;

    expect(required("get_settings")).toEqual(["node"]);
    expect(required("set_settings")).toEqual(["node", "values"]);
  });

  test("tells the model to call describe_element before it sets an element type for the first time", async () => {
    const { system } = await sent();

    expect(system).toContain("describe_element for each element type that you add or style for the first time");
  });

  test("shows the agentDescription of an element only when it has one", async () => {
    const { system } = await sent({
      ...context,
      catalog: [
        { id: "a:one", label: "One", hasChildren: false, childrenType: "*", agentDescription: "A small label." },
        { id: "a:two", label: "Two", hasChildren: false, childrenType: "*" },
      ],
    });

    expect(system).toContain('"agentDescription":"A small label."');
    expect(system.match(/agentDescription/g)).toHaveLength(1);
  });

  test("offers the describe and canvas tools, and parent is not required on add and move", async () => {
    const { tools } = await sent();
    const names = tools.map((tool) => tool.function.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "describe_element",
        "describe_advanced",
        "select_element",
        "inspect_element_html",
        "find_nodes_by_keyword",
      ])
    );
    for (const name of ["add_element", "move_element"]) {
      expect(tools.find((tool) => tool.function.name === name)?.function.parameters.required).not.toContain("parent");
    }
  });
});

describe("the generate_image tool", () => {
  async function toolList() {
    gatewayReplies({ role: "assistant", content: "ok" });
    await askAssistant(stored, hello, context);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    fetchMock.mockReset();
    return body.tools as { function: { name: string; description: string; parameters: { properties: Record<string, { enum?: string[] }>; required: string[] } } }[];
  }
  const imageTool = async () => (await toolList()).find((tool) => tool.function.name === "generate_image");

  test("is not in the tool list without the image env vars", async () => {
    expect(await imageTool()).toBeUndefined();

    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    expect(await imageTool()).toBeUndefined();
  });

  test("is in the tool list with both, and offers pick_media always", async () => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");

    const tools = await toolList();

    expect(tools.map((tool) => tool.function.name)).toContain("generate_image");
    expect(tools.map((tool) => tool.function.name)).toContain("pick_media");
  });

  test("takes its size from AI_IMAGE_SIZES, and 1024x1024 when that is not set", async () => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");
    expect((await imageTool())?.function.parameters.properties.size.enum).toEqual(["1024x1024"]);

    vi.stubEnv("AI_IMAGE_SIZES", "1280x768, 768x1280");
    const tool = await imageTool();
    expect(tool?.function.parameters.properties.size.enum).toEqual(["1280x768", "768x1280"]);
    expect(tool?.function.parameters.required).toEqual(["prompt", "alt"]);
  });

  test("tells the model to call it only when the author asks for it", async () => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");

    expect((await imageTool())?.function.description).toMatch(/only when the author asks for it/);
  });

  test("tells the model to describe only the picture", async () => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");

    expect((await imageTool())?.function.description).toMatch(/never its use on the page/);
  });
});

describe("generateImage", () => {
  beforeEach(() => {
    vi.stubEnv("AI_IMAGE_BASE_URL", "http://images.test/v1/");
    vi.stubEnv("AI_IMAGE_MODEL", "z-image");
    vi.stubEnv("AI_IMAGE_SIZES", "1280x768,768x1280");
  });

  const imageReply = (data: unknown = [{ b64_json: "QUJD" }]) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data })));

  test("posts the prompt to the images endpoint, with the first size as the default", async () => {
    imageReply();

    const result = await generateImage(stored, "a bakery", undefined);

    expect(result).toEqual({ ok: true, image: "QUJD" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://images.test/v1/images/generations");
    expect(JSON.parse(init.body)).toEqual({
      model: "z-image",
      prompt: "a bakery",
      size: "1280x768",
      n: 1,
      response_format: "b64_json",
    });
    expect(init.signal).toBeUndefined();
  });

  test("sends the size that was asked for, when it is in the list", async () => {
    imageReply();

    await generateImage(stored, "a bakery", "768x1280");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).size).toBe("768x1280");

    const refused = await generateImage(stored, "a bakery", "10x10");
    expect(refused.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("runs the same permission check as the assistant", async () => {
    guards.edit.mockResolvedValue(undefined);

    const result = await generateImage(stored, "a bakery", undefined);

    expect(result).toEqual({ ok: false, error: "You cannot use the assistant on this page." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("needs the assistant capability", async () => {
    guards.use.mockResolvedValue(false);

    const result = await generateImage(stored, "a bakery", undefined);

    expect(result).toEqual({ ok: false, error: "You cannot use the assistant on this page." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a new page is checked by its type", async () => {
    guards.create.mockResolvedValue(undefined);

    expect((await generateImage(draft, "a bakery", undefined)).ok).toBe(false);
    expect(guards.create).toHaveBeenCalledWith("page");
  });

  test("is not available without the image env vars", async () => {
    vi.stubEnv("AI_IMAGE_MODEL", "");

    expect((await generateImage(stored, "a bakery", undefined)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a non-2xx status gives the not reachable error with the status", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 502 }));

    expect(await generateImage(stored, "a bakery", undefined)).toEqual({
      ok: false,
      error: "The image server is not reachable (status 502).",
    });
  });

  test("a network failure and an answer without an image are errors", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    expect((await generateImage(stored, "a bakery", undefined)).ok).toBe(false);

    imageReply([]);
    expect((await generateImage(stored, "a bakery", undefined)).ok).toBe(false);
  });
});
