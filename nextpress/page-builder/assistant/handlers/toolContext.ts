import type { PickedMedia } from "NextPress/media/pickedMedia";
import type { GeneratedImage } from "NextPress/page-builder/assistantActions";
import type { BuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import type { OriginalStylesheet } from "NextPress/page-builder/builder-stylesheets/originalStylesheets";
import type { CaptureResult, Mark } from "../capture";
import type { AssistantPage } from "../types";

// A call has a line for each change, and its problems are the changes that failed while the
// rest went through. A result is what a read-only call returns to the model.
// Where a chat line leads: the node, the setting in it and the viewport that the change was for.
export interface ChatLink {
  node?: string;
  setting?: string;
  viewport?: string;
}

export interface ChatEntry extends ChatLink {
  text: string;
  // Thumbnails that the line shows.
  images?: string[];
}

// Images for the model of `of`, for example "n1, n2" or "the page". The chat format takes them in a
// user message, after the results. `outlines` names the color of each marked node, because the
// images have no text.
export interface Capture {
  of: string;
  images: string[];
  outlines?: string;
}

export type Outcome =
  | {
      ok: true;
      lines: ChatEntry[];
      node?: string;
      problems?: string[];
      warnings?: string[];
      result?: unknown;
      // What an add placed, one line for each node with its alias, children indented.
      inserted?: string[];
      // The element ids of the nodes that an add placed.
      added?: string[];
      // The run stops after this round, with no new request to the model.
      ends?: boolean;
      capture?: Capture;
    }
  | { ok: false; error: string };

// The keys that the model has met, with the alias of each: n1, n2 for nodes, m1, m2 for media.
// An alias never changes and is never reused, so the model can keep one across rounds.
export class Aliases<Key extends string | number> {
  private byKey = new Map<Key, string>();
  private byAlias = new Map<string, Key>();
  private count = 0;

  constructor(private readonly prefix: string) {}

  of(key: Key): string {
    let alias = this.byKey.get(key);
    if (!alias) {
      alias = `${this.prefix}${++this.count}`;
      this.byKey.set(key, alias);
      this.byAlias.set(alias, key);
    }
    return alias;
  }

  keyOf(alias: unknown): Key | undefined {
    return typeof alias === "string" ? this.byAlias.get(alias) : undefined;
  }
}

// What happens to a generated image once the author decides. One callback for each way it ends.
export interface ImageDecisions {
  onUse: (image: string) => Promise<Outcome>;
  onDiscard: (reason?: string) => Outcome;
  onFailed: (error: string) => Outcome;
  onStop: () => Outcome;
}

export interface ResultVerdict {
  satisfied: boolean;
  reason?: string;
}

// What every tool shares. The manager's functions read the tree of their own
// render, so `builder` is always the latest one.
export interface ToolContext {
  readonly builder: BuilderManager;
  readonly aliases: Aliases<string>;
  readonly mediaAliases: Aliases<number>;
  readonly page: AssistantPage;
  // The element ids that describe_element has listed in this chat.
  readonly described: Set<string>;
  // Opens the file picker over the builder and waits. Undefined when the author closes it.
  pickFiles: (multiple: boolean) => Promise<PickedMedia[] | undefined>;
  // Generates an image and shows it to the author, until they use it, discard it or stop.
  reviewImage: (generate: () => Promise<GeneratedImage>, decisions: ImageDecisions) => Promise<Outcome>;
  // Shows the question with its options in the chat and waits. Undefined when the author stops.
  askAuthor: (question: string, options: string[]) => Promise<string | undefined>;
  // Asks the author whether the result is right and waits. Undefined when the author stops.
  confirmResult: (question: string) => Promise<ResultVerdict | undefined>;
  // The changes that the author made to the tree by hand in this chat, newest last.
  authorChanges: () => string[];
  // The page stylesheets as the author wrote them, or undefined when the server cannot read them.
  originalStylesheets: () => Promise<OriginalStylesheet[] | undefined>;
  // Draws the nodes with these keys, or the whole page without keys. The marked nodes get an outline.
  capture: (keys?: string[], marks?: Mark[]) => Promise<CaptureResult>;
  // What the last change must show before the run goes on.
  expect: (ready: () => boolean) => void;
  // Waits until a commit shows what `expect` was given.
  settle: () => Promise<void>;
}

export type ToolArgs = Record<string, unknown>;

export const fail = (error: string) => ({ ok: false as const, error });

// A result for the model with no chat line.
export const alone = (result: unknown): Outcome => ({ ok: true, lines: [], result });

// A model that writes a broken id often starts it right, so name the id that it starts with.
export function unknownElement(context: ToolContext, id: unknown): string {
  const given = typeof id === "string" ? id : JSON.stringify(id);
  const near = typeof id === "string" ? context.builder.elements.find((element) => id.startsWith(element.id)) : undefined;
  const hint = near ? ` Did you mean ${near.id}? The elementId holds only the id, nothing else.` : "";
  return `There is no element with the id ${given}. Use an id from the catalog.${hint}`;
}

export const blockedNode = (context: ToolContext, key: string) =>
  `${nameOf(context, key)} is an element that the author's role cannot edit.`;

// A node of the alias that is still in the tree. The author can remove one
// between rounds.
export function nodeOf(context: ToolContext, alias: unknown) {
  const key = context.aliases.keyOf(alias);
  const node = key ? context.builder.nodeByKey(key) : undefined;
  return key && node ? { key, node } : undefined;
}

export const unknownAlias = (alias: unknown) =>
  fail(`There is no node with the alias ${JSON.stringify(alias)} in the page. Use an alias from the outline.`);

// The label and the number of the alias, for example "Container 2". The
// element id is passed for a node that the tree of this render does not hold yet.
export function nameOf(context: ToolContext, key: string, elementId = context.builder.nodeByKey(key)?.elementId ?? "") {
  return `${context.builder.labelFor(elementId)} ${context.aliases.of(key).slice(1)}`;
}

// The label alone, for the chat: the author reads it next to a link to the node.
export const shortName = (context: ToolContext, key: string, elementId = context.builder.nodeByKey(key)?.elementId ?? "") =>
  context.builder.labelFor(elementId);

export const shortTarget = (context: ToolContext, parentKey: string | null) =>
  parentKey === null ? "the page" : shortName(context, parentKey);

export const targetName = (context: ToolContext, parentKey: string | null) =>
  parentKey === null ? "the page" : nameOf(context, parentKey);
