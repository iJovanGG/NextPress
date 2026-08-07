"use server";

import { findPageById } from "NextPress/db/queries/pages";
import {
  canCurrentUserCreatePageOfType,
  canCurrentUserEditPage,
} from "NextPress/guards/pageGuards";
import { canCurrentUserUseBuilderAssistant } from "NextPress/guards/sectionGuards";
import { chosenModels } from "./assistant/chosenModels";
import { assistantConfig, imageConfig } from "./assistant/config";
import { MAX_IMAGES } from "./assistant/imageSize";
import { systemPrompt } from "./assistant/prompt";
import { assistantTools } from "./assistant/tools";
import type {
  AssistantContext,
  AssistantMessage,
  AssistantPage,
  AssistantReply,
  AssistantToolCall,
} from "./assistant/types";

const NOT_REACHABLE: AssistantReply = { kind: "error", error: "The assistant is not reachable." };
const QUOTA_USED_UP: AssistantReply = {
  kind: "error",
  error: "The model's quota is used up. Wait, then press Retry.",
};

// Gives the same answer as the builder route: the capability, then a stored page
// needs edit access and a new one needs create access for its type.
async function mayUseBuilderOn(page: AssistantPage): Promise<boolean> {
  if (!(await canCurrentUserUseBuilderAssistant())) return false;
  if (page.id === undefined) {
    return (await canCurrentUserCreatePageOfType(page.pageType)) !== undefined;
  }
  return (await canCurrentUserEditPage(await findPageById(page.id))) !== undefined;
}

function wire(message: AssistantMessage) {
  if (message.role === "tool") {
    return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  }
  if (message.role === "assistant" && message.toolCalls?.length) {
    return {
      role: "assistant",
      content: message.content,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        extra_content: call.extraContent,
      })),
    };
  }
  if (message.role === "user" && message.images?.length) {
    return {
      role: "user",
      content: [
        ...(message.content ? [{ type: "text", text: message.content }] : []),
        ...message.images.map((url) => ({ type: "image_url", image_url: { url } })),
      ],
    };
  }
  return message;
}

// Some models write their reasoning into the text, ending with </think>.
function withoutReasoning(content: string): string {
  const end = content.lastIndexOf("</think>");
  return (end === -1 ? content : content.slice(end + "</think>".length)).trim();
}

// A call whose arguments are not a JSON object carries the reason, so the
// browser rejects it and the model can try again.
function toolCall(raw: unknown, position: number): AssistantToolCall | undefined {
  const call = raw as {
    id?: unknown;
    extra_content?: unknown;
    function?: { name?: unknown; arguments?: unknown };
  };
  if (typeof call?.function?.name !== "string") return undefined;

  const base = {
    id: typeof call.id === "string" ? call.id : `call_${position}`,
    name: call.function.name,
    extraContent: call.extra_content,
  };

  let args: unknown = call.function.arguments;
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      return { ...base, arguments: {}, argumentError: "The arguments are not valid JSON." };
    }
  }
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    return { ...base, arguments: {}, argumentError: "The arguments must be a JSON object." };
  }
  return { ...base, arguments: args as Record<string, unknown> };
}

// Talks to the model and nothing else. The browser applies the changes, through
// the same builder functions as a drag and drop.
export async function askAssistant(
  page: AssistantPage,
  messages: AssistantMessage[],
  context: AssistantContext
): Promise<AssistantReply> {
  if (!(await mayUseBuilderOn(page))) {
    return { kind: "error", error: "You cannot use the assistant on this page." };
  }

  const config = assistantConfig();
  if (!config) return { kind: "error", error: "The assistant is not set up." };

  const sentImages = messages.flatMap((message) => (message.role === "user" ? (message.images ?? []) : []));
  // The model server fetches a link, so only the JPEG data URLs of the chat go through.
  if (sentImages.some((url) => !url.startsWith("data:image/jpeg;base64,"))) {
    return { kind: "error", error: "An image is not in the form the chat sends." };
  }
  if (messages.some((message) => message.role === "user" && (message.images?.length ?? 0) > MAX_IMAGES)) {
    return { kind: "error", error: `A message holds a maximum of ${MAX_IMAGES} images.` };
  }

  const { model, effort } = await chosenModels(config);
  let reply: unknown;
  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(config.apiKey && { Authorization: `Bearer ${config.apiKey}` }),
      },
      body: JSON.stringify({
        model,
        stream: false,
        reasoning_effort: effort,
        tools: assistantTools(),
        messages: [{ role: "system", content: systemPrompt(context) }, ...messages.map(wire)],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (response.status === 429) return QUOTA_USED_UP;
    if (!response.ok) {
      return { kind: "error", error: `The assistant is not reachable (status ${response.status}).` };
    }
    reply = await response.json();
  } catch {
    return NOT_REACHABLE;
  }

  const body = reply as {
    choices?: { message?: { content?: unknown; tool_calls?: unknown } }[];
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const message = body.choices?.[0]?.message;
  const { prompt_tokens: prompt, completion_tokens: completion } = body.usage ?? {};
  const usage = {
    ...(typeof prompt === "number" && { promptTokens: prompt }),
    ...(typeof completion === "number" && { completionTokens: completion }),
  };

  if (Array.isArray(message?.tool_calls) && message.tool_calls.length > 0) {
    const calls = message.tool_calls.map(toolCall).filter((call) => call !== undefined);
    if (calls.length > 0) return { kind: "tools", calls, ...usage };
  }
  return typeof message?.content === "string"
    ? { kind: "text", text: withoutReasoning(message.content), ...usage }
    : NOT_REACHABLE;
}

export type GeneratedImage = { ok: true; image: string } | { ok: false; error: string };

// Returns the image as base64. A generation takes about a minute, so the call has no timeout.
export async function generateImage(
  page: AssistantPage,
  prompt: string,
  size: string | undefined
): Promise<GeneratedImage> {
  if (!(await mayUseBuilderOn(page))) {
    return { ok: false, error: "You cannot use the assistant on this page." };
  }

  const config = imageConfig();
  if (!config) return { ok: false, error: "Image generation is not set up." };
  const chosen = size ?? config.sizes[0];
  if (!config.sizes.includes(chosen)) {
    return { ok: false, error: `The size must be one of ${config.sizes.join(", ")}.` };
  }

  let reply: { data?: { b64_json?: unknown }[] };
  try {
    const response = await fetch(`${config.baseUrl}/images/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, prompt, size: chosen, n: 1, response_format: "b64_json" }),
    });
    if (!response.ok) {
      return { ok: false, error: `The image server is not reachable (status ${response.status}).` };
    }
    reply = await response.json();
  } catch {
    return { ok: false, error: "The image server is not reachable." };
  }

  const image = reply.data?.[0]?.b64_json;
  return typeof image === "string" && image
    ? { ok: true, image }
    : { ok: false, error: "The image server sent no image." };
}
