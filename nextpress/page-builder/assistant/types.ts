// The page the chat talks about: a stored page by id, or a new page by its type.
export interface AssistantPage {
  id?: number;
  pageType: string;
}

export interface AssistantToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  // Set when the model sent arguments that are not a JSON object.
  argumentError?: string;
  // Provider data that the next request must send back, for example the Gemini thought signature.
  extraContent?: unknown;
}

// A user message holds its images as JPEG data URLs. `capture` marks the message that
// carries the images of a capture_canvas call, not the author's own images.
export type AssistantMessage =
  | { role: "user"; content: string; images?: string[]; capture?: true }
  | { role: "assistant"; content: string; toolCalls?: AssistantToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

// promptTokens is the size of the conversation that the model read for this reply.
// completionTokens is the size of the reply itself.
export interface ReplyUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export type AssistantReply =
  | ({ kind: "text"; text: string } & ReplyUsage)
  | ({ kind: "tools"; calls: AssistantToolCall[] } & ReplyUsage)
  | { kind: "error"; error: string };

// A node as the model sees it. The alias stands for the real node key.
export interface OutlineNode {
  alias: string;
  elementId: string;
  label: string;
  // What the node can take as children now, for example "holds core:container".
  holds: string;
  children: OutlineNode[];
}

export interface CatalogEntry {
  id: string;
  label: string;
  // What the element is for, when its addon says.
  agentDescription?: string;
  hasChildren: boolean;
  childrenType: string | string[];
  childrenExclude?: string | string[];
  maxChildren?: number;
}

// What the browser tells the model about the page at the start of each round.
export interface AssistantContext {
  outline: OutlineNode[];
  catalog: CatalogEntry[];
  // The alias of the selected node.
  selected?: string;
  // What the canvas shows, and so what the tools that read the canvas read.
  view: { viewport: string; dark: boolean };
}
