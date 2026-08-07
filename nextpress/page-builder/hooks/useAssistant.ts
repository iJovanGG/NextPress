"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ADD_COLUMNS,
  ADD_ELEMENT,
  APPLIED_CSS,
  ASK_AUTHOR,
  AUTHOR_CHANGES,
  CONFIRM_RESULT,
  DESCRIBE_ADVANCED,
  DESCRIBE_ELEMENT,
  DUPLICATE_ELEMENT,
  FIND_NODES_BY_KEYWORD,
  GET_SETTINGS,
  INSPECT_ELEMENT_HTML,
  MEASURE_NODE,
  MOVE_ELEMENT,
  GENERATE_IMAGE,
  CAPTURE_CANVAS,
  PICK_MEDIA,
  REMOVE_ELEMENT,
  SET_SETTINGS,
  SELECT_ELEMENT,
} from "NextPress/page-builder/assistant/tools";
import type {
  AssistantContext,
  AssistantMessage,
  AssistantPage,
  AssistantReply,
  AssistantToolCall,
} from "NextPress/page-builder/assistant/types";
import { buildContext } from "NextPress/page-builder/assistant/handlers/outline";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import type { CanvasNode } from "NextPress/documents/tree";
import type { GeneratedImage } from "NextPress/page-builder/assistantActions";
import { captureImages } from "NextPress/page-builder/assistant/capture";
import { MAX_IMAGES } from "NextPress/page-builder/assistant/imageSize";
import { captureCanvas } from "NextPress/page-builder/assistant/handlers/captureTools";
import { generateImageTool, pickMediaTool } from "NextPress/page-builder/assistant/handlers/mediaTools";
import { askAuthorTool, confirmResultTool } from "NextPress/page-builder/assistant/handlers/authorTools";
import { appliedCss } from "NextPress/page-builder/assistant/handlers/cssTools";
import {
  authorChangesTool,
  snapshotOf,
  treeChanges,
  type TreeSnapshot,
} from "NextPress/page-builder/assistant/handlers/treeChanges";
import { getOriginalStylesheets } from "NextPress/page-builder/builder-stylesheets/canvasActions";
import type { OriginalStylesheet } from "NextPress/page-builder/builder-stylesheets/originalStylesheets";
import {
  Aliases,
  fail,
  nodeOf,
  type Capture,
  type ChatLink,
  type ImageDecisions,
  type Outcome,
  type ResultVerdict,
  type ToolArgs,
  type ToolContext,
} from "NextPress/page-builder/assistant/handlers/toolContext";
import {
  boxOf,
  findNodesByKeyword,
  inspectElementHtml,
  measureNode,
  selectElement,
} from "NextPress/page-builder/assistant/handlers/canvasTools";
import { describeAdvanced, describeElement } from "NextPress/page-builder/assistant/handlers/describeTools";
import { getSettings, setSettings } from "NextPress/page-builder/assistant/handlers/settingsTools";
import {
  addColumns,
  addElement,
  duplicateElement,
  moveElement,
  removeElement,
} from "NextPress/page-builder/assistant/handlers/treeTools";
import type { BuilderManager } from "./useBuilderManager";

const STOPPED = "Stopped. Changes already made stay on the page.";
const MAX_COMMIT_CHECKS = 50;
// A model that fails this many calls in a row repeats itself, so the run ends.
const MAX_FAILED_CALLS = 4;
// Small models tend to repeat a call that worked.
const DONE_HINT = "The change is done. If the request is complete, answer in plain words and call no more tools.";

// For a call that the same round follows with more calls of its kind.
const CHANGE_HINT = "The change is done.";
const SETTINGS_HINT =
  "The new nodes are on the page. Now give each new node the settings that it still needs with set_settings: one call for each node, all in one reply.";
const checkHint = (nodes: string[]) =>
  `The settings are set. Before you answer, check the result: call capture_canvas with nodes ${JSON.stringify(nodes)}, or read the nodes with get_settings. Fix what is wrong, then call confirm_result.`;
// After a capture, a model tends to fix one difference and capture again.
const recheckHint = (nodes: string[]) =>
  `The settings are set. Fix all the differences that the last capture shows before you capture again, all in one reply: add_element for a missing element, remove_element for an extra one, and one set_settings call for each node for the rest. When all are fixed, call capture_canvas with nodes ${JSON.stringify(nodes)}. Then call confirm_result.`;

const holds = (node: CanvasNode, key: string): boolean =>
  node.children.some((child) => child.key === key || holds(child, key));

// The nodes that the run added, or else the nodes that the round set. Only the ones still on
// the page, without a node that another one of them holds.
function checkTargets(context: ToolContext, built: string[], calls: AssistantToolCall[]): string[] {
  const aliases = built.length > 0 ? built : calls.filter((call) => call.name === SET_SETTINGS).map((call) => call.arguments.node);
  const nodes = [...new Set(aliases)].flatMap((alias) => nodeOf(context, alias) ?? []);
  return nodes
    .filter(({ key }) => !nodes.some(({ node }) => holds(node, key)))
    .map(({ key }) => context.aliases.of(key))
    .slice(-MAX_IMAGES);
}

const WARNING_HINT = "The change is made, with warnings. Read them: if the result is not what the author asked, correct it before you answer.";
const PROBLEM_HINT =
  "The command was partly successful: all but the problems is done. The nodes in inserted, if any, are on the page: do not add them again. Read the problems, then fix them on the nodes with their aliases, or tell the author what failed.";

// A small model sometimes writes the call as JSON text instead of making it.
function looksLikeToolCall(text: string): boolean {
  return /^\s*[{[]/.test(text) && /"(tool|tool_calls|name|function|elementId|element_id)"\s*:/.test(text);
}

export interface ChatLine extends ChatLink {
  id: number;
  kind: "user" | "assistant" | "applied" | "rejected" | "error" | "note";
  text: string;
  // The images of a user line, as shown in the chat.
  images?: string[];
}

const IMAGE_REMOVED = "[image removed]";

// The model reads an image that was replaced as this text. The chat keeps the thumbnail.
function replaceImages(
  conversation: AssistantMessage[],
  isReplaced: (message: AssistantMessage & { role: "user" }) => boolean
): AssistantMessage[] {
  return conversation.map((message) =>
    message.role === "user" && message.images?.length && isReplaced(message)
      ? { role: "user", content: [message.content, ...message.images.map(() => IMAGE_REMOVED)].filter(Boolean).join("\n") }
      : message
  );
}

// An image of the author and an image of a capture never replace each other.
const withoutUserImages = (conversation: AssistantMessage[]) => replaceImages(conversation, (message) => !message.capture);
const withoutCaptureImages = (conversation: AssistantMessage[]) => replaceImages(conversation, (message) => !!message.capture);

// The model can compare a fix with the captures before it. Older ones go, so a long run stays small.
const MAX_CAPTURES = 3;
function withNewestCaptures(conversation: AssistantMessage[]): AssistantMessage[] {
  const captures = conversation.filter((message) => message.role === "user" && message.capture && message.images?.length);
  const old = new Set(captures.slice(0, -MAX_CAPTURES));
  return replaceImages(conversation, (message) => old.has(message));
}

// A question of ask_author, until the author answers it with an option or a typed text.
export interface AuthorQuestion {
  question: string;
  options: string[];
  answer: (text: string) => void;
}

// A question of confirm_result. A Yes removes the captures.
export interface ResultCheck {
  question: string;
  satisfied: () => void;
  notSatisfied: (reason?: string) => void;
}

// The picker that pick_media waits for. The chat panel renders the modal from it.
export interface PickRequest {
  multiple: boolean;
  pick: (picked: PickedMedia[]) => void;
  close: () => void;
}

// A generated image on its way to the author's decision.
export type ImageReview = { status: "generating" } | { status: "ready"; image: string };

export interface Assistant {
  lines: ChatLine[];
  running: boolean;
  // The chat and every tool call with its result, as text that the author can paste elsewhere.
  exportChat: () => string;
  // The size of the conversation in the last reply of the model, in tokens.
  contextTokens?: number;
  // The tokens that the replies of this chat read and wrote so far. Clear resets them.
  inputTokens: number;
  outputTokens: number;
  pickRequest?: PickRequest;
  imageReview?: ImageReview;
  authorQuestion?: AuthorQuestion;
  resultCheck?: ResultCheck;
  // Selects a node that a chat line is about, so its settings open. A removed node is skipped.
  openNode: (link: ChatLink) => void;
  // Uploads the image that the author looks at.
  acceptImage: () => void;
  // Generates the same prompt again, and the new image replaces the old one.
  tryAgain: () => void;
  // Rejects the image. The reason goes to the model.
  discardImage: (reason?: string) => void;
  // True when the last run ended before the model gave its final answer.
  canRetry: boolean;
  // Images are JPEG data URLs. A message can have images and no text.
  send: (text: string, images?: string[]) => Promise<void>;
  // Shows a short message in the chat, for example why an image was refused.
  notify: (text: string) => void;
  // Sends the same conversation again, with no new message.
  retry: () => Promise<void>;
  // Ends the run at once and skips the calls not applied yet. The changes made so far stay.
  stop: () => void;
  clear: () => void;
}

export type AskAssistant = (
  page: AssistantPage,
  messages: AssistantMessage[],
  context: AssistantContext
) => Promise<AssistantReply>;

// Shows each request, reply and tool call in the browser console of `next dev`.
function devLog(what: string, data: unknown) {
  if (process.env.NODE_ENV === "development") console.log(`[assistant] ${what}`, data);
}

// A read-only call gives its result, and no hint that the work is done. `step` is the
// hint for the work of the round, and problems or warnings come first.
function toolResult(outcome: Outcome, step = DONE_HINT, hints: string[] = []) {
  if (!outcome.ok) return outcome;
  if (outcome.result !== undefined) return { ok: true, result: outcome.result };
  const next = outcome.problems?.length ? PROBLEM_HINT : outcome.warnings?.length ? WARNING_HINT : step;
  return {
    ok: true,
    node: outcome.node,
    problems: outcome.problems,
    warnings: outcome.warnings,
    inserted: outcome.inserted,
    ...(hints.length > 0 && { hints }),
    next,
  };
}

const ADDS = [ADD_ELEMENT, ADD_COLUMNS];

// The last add of a round asks for the settings, and the last set_settings asks for a check.
function stepHint(calls: AssistantToolCall[], index: number, check: () => string): string | undefined {
  const name = calls[index].name;
  const later = calls.slice(index + 1);
  if (ADDS.includes(name)) return later.some((call) => ADDS.includes(call.name)) ? CHANGE_HINT : SETTINGS_HINT;
  if (name === SET_SETTINGS) return later.some((call) => call.name === SET_SETTINGS) ? CHANGE_HINT : check();
  return undefined;
}

// A conversation that does not end with a text reply of the model.
function unanswered(conversation: AssistantMessage[]): boolean {
  const last = conversation.at(-1);
  return last !== undefined && !(last.role === "assistant" && !last.toolCalls?.length);
}

const CONTEXT_CHANGED =
  "The simulated context changed since your last message. The HTML, the CSS, the structure and the settings that you read before may be invalid. Read them again before you rely on them.";
const CONTEXT_LINE = "The simulated context changed. The assistant knows that what it read may be invalid.";
const treeChangedNote = (changes: string[]) =>
  `The author changed the page by hand since your last message. ${changes.join(" ")} What you read before about these nodes may be invalid.`;

// `context` names the simulated context of the builder, for example the simulated user. A change of
// it can change the page that the canvas shows.
export function useAssistant(
  builder: BuilderManager,
  ask: AskAssistant,
  page: AssistantPage,
  context = ""
): Assistant {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [running, setRunning] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [contextTokens, setContextTokens] = useState<number>();
  const [inputTokens, setInputTokens] = useState(0);
  const [outputTokens, setOutputTokens] = useState(0);
  const stylesheets = useRef<Promise<OriginalStylesheet[] | undefined>>(undefined);
  const conversation = useRef<AssistantMessage[]>([]);
  const aliases = useRef(new Aliases<string>("n"));
  const mediaAliases = useRef(new Aliases<number>("m"));
  const described = useRef(new Set<string>());
  const [pickRequest, setPickRequest] = useState<PickRequest>();
  const [imageReview, setImageReview] = useState<ImageReview>();
  const [authorQuestion, setAuthorQuestion] = useState<AuthorQuestion>();
  const [resultCheck, setResultCheck] = useState<ResultCheck>();
  // True when the author's Yes ended the run. The last tool result then waits for the next message.
  const closedByAuthor = useRef(false);
  // The number of the last capture in the conversation.
  const captureCount = useRef(0);
  // Ends the wait for the author, if there is one, as a close or a stop.
  const endAuthorWait = useRef<(() => void) | null>(null);
  const imageChoice = useRef<{ use: () => void; again: () => void; discard: (reason?: string) => void } | null>(null);
  const nextId = useRef(0);
  const transcript = useRef<string[]>([]);
  const record = (title: string, body: unknown) => {
    transcript.current.push(`## ${title}\n${typeof body === "string" ? body : JSON.stringify(body)}`);
  };
  // Each clear starts a new generation, so a run that clear cut off stays silent.
  const generation = useRef(0);
  const active = useRef(false);
  const stopped = useRef(false);
  const stopSignal = useRef<(() => void) | null>(null);

  // The manager's functions read the tree of their own render, so every change
  // waits until a commit shows it before the next one is applied.
  // The context now, and the context that the model was last told about.
  const latestContext = useRef(context);
  const toldContext = useRef<string>(undefined);
  // The tree as the model knows it, the changes of the author that it was not told yet, and the
  // ones that it was told.
  const seenTree = useRef<TreeSnapshot>(undefined);
  const untoldChanges = useRef<string[]>([]);
  const toldChanges = useRef<string[]>([]);
  const latest = useRef(builder);
  const waiters = useRef<{ ready: () => boolean; resolve: () => void; checks: number }[]>([]);
  const releaseWaiters = (all: boolean) => {
    waiters.current = waiters.current.filter((waiter) => {
      // A change that never shows must not hold the run for ever.
      const done = all || waiter.ready() || ++waiter.checks >= MAX_COMMIT_CHECKS;
      if (done) waiter.resolve();
      return !done;
    });
  };
  useEffect(() => {
    latest.current = builder;
    latestContext.current = context;
  });
  useEffect(() => releaseWaiters(false));
  useEffect(
    () => () => {
      generation.current++;
      releaseWaiters(true);
    },
    []
  );
  // What the last change must show before the run goes on.
  const pending = useRef<(() => boolean) | undefined>(undefined);
  const settle = async () => {
    const ready = pending.current;
    pending.current = undefined;
    if (!ready || ready()) return;
    await new Promise<void>((resolve) => waiters.current.push({ ready, resolve, checks: 0 }));
  };


  const show = useCallback((kind: ChatLine["kind"], text: string, link: ChatLink & { images?: string[] } = {}) => {
    if (kind === "user" || kind === "assistant" || kind === "error" || kind === "note") {
      const title = kind === "user" ? "User" : kind === "assistant" ? "Assistant" : kind === "note" ? "Note" : "Error";
      const body = [text, ...(link.images ?? []).map(() => "[image]")].filter(Boolean).join("\n");
      transcript.current.push(`## ${title}\n${body}`);
    }
    setLines((current) => [...current, { id: nextId.current++, kind, text, ...link }]);
  }, []);

  const toolContext: ToolContext = {
    get builder() {
      return latest.current;
    },
    get aliases() {
      return aliases.current;
    },
    get mediaAliases() {
      return mediaAliases.current;
    },
    page,
    get described() {
      return described.current;
    },
    authorChanges: () => {
      findTreeChanges();
      toldChanges.current.push(...untoldChanges.current);
      untoldChanges.current = [];
      return toldChanges.current;
    },
    originalStylesheets: async () => {
      // The files do not change while the builder is open, so one read serves the whole chat.
      stylesheets.current ??= getOriginalStylesheets(page.pageType).catch(() => undefined);
      const read = await stylesheets.current;
      if (!read) stylesheets.current = undefined;
      return read;
    },
    capture: captureImages,
    pickFiles: (multiple) =>
      new Promise<PickedMedia[] | undefined>((resolve) => {
        const done = (picked?: PickedMedia[]) => {
          endAuthorWait.current = null;
          setPickRequest(undefined);
          resolve(picked);
        };
        endAuthorWait.current = () => done();
        setPickRequest({ multiple, pick: done, close: () => done() });
      }),
    reviewImage: (generate, decisions: ImageDecisions) =>
      new Promise<Outcome>((resolve) => {
        let over = false;
        const finish = (decide: () => Outcome | Promise<Outcome>) => {
          if (over) return;
          over = true;
          endAuthorWait.current = null;
          imageChoice.current = null;
          setImageReview(undefined);
          resolve(decide());
        };
        const start = () => {
          imageChoice.current = null;
          setImageReview({ status: "generating" });
          generate().then(
            (made: GeneratedImage) => {
              if (over) return;
              if (!made.ok) return finish(() => decisions.onFailed(made.error));
              setImageReview({ status: "ready", image: made.image });
              imageChoice.current = {
                use: () => finish(() => decisions.onUse(made.image)),
                again: start,
                discard: (reason) => finish(() => decisions.onDiscard(reason)),
              };
            },
            () => finish(() => decisions.onFailed("The image server is not reachable."))
          );
        };
        endAuthorWait.current = () => finish(decisions.onStop);
        start();
      }),
    askAuthor: (question, options) =>
      new Promise<string | undefined>((resolve) => {
        show("assistant", question);
        const done = (answer?: string) => {
          endAuthorWait.current = null;
          setAuthorQuestion(undefined);
          if (answer !== undefined) show("user", answer);
          resolve(answer);
        };
        endAuthorWait.current = () => done();
        setAuthorQuestion({
          question,
          options,
          answer: (text) => {
            if (text.trim()) done(text.trim());
          },
        });
      }),
    confirmResult: (question) =>
      new Promise<ResultVerdict | undefined>((resolve) => {
        show("assistant", question);
        const done = (verdict?: ResultVerdict) => {
          endAuthorWait.current = null;
          setResultCheck(undefined);
          if (verdict?.satisfied) show("note", "You are satisfied with the work done.");
          else if (verdict) show("user", verdict.reason ? `No: ${verdict.reason}` : "No");
          if (verdict?.satisfied) conversation.current = withoutCaptureImages(conversation.current);
          resolve(verdict);
        };
        endAuthorWait.current = () => done();
        setResultCheck({
          question,
          satisfied: () => done({ satisfied: true }),
          notSatisfied: (reason) => done({ satisfied: false, reason: reason?.trim() || undefined }),
        });
      }),
    expect: (ready) => {
      pending.current = ready;
    },
    settle,
  };

  type Handler = (context: ToolContext, args: ToolArgs) => Outcome | Promise<Outcome>;
  const handlers: Record<string, Handler> = {
    [ADD_ELEMENT]: addElement,
    [ADD_COLUMNS]: addColumns,
    [MOVE_ELEMENT]: moveElement,
    [REMOVE_ELEMENT]: removeElement,
    [DUPLICATE_ELEMENT]: duplicateElement,
    [DESCRIBE_ELEMENT]: describeElement,
    [DESCRIBE_ADVANCED]: describeAdvanced,
    [SELECT_ELEMENT]: selectElement,
    [INSPECT_ELEMENT_HTML]: inspectElementHtml,
    [MEASURE_NODE]: measureNode,
    [APPLIED_CSS]: appliedCss,
    [FIND_NODES_BY_KEYWORD]: findNodesByKeyword,
    [GET_SETTINGS]: getSettings,
    [SET_SETTINGS]: setSettings,
    [PICK_MEDIA]: pickMediaTool,
    [GENERATE_IMAGE]: generateImageTool,
    [CAPTURE_CANVAS]: captureCanvas,
    [ASK_AUTHOR]: askAuthorTool,
    [CONFIRM_RESULT]: confirmResultTool,
    [AUTHOR_CHANGES]: authorChangesTool,
  };

  const apply = async (toolCall: AssistantToolCall): Promise<Outcome> => {
    const handler = handlers[toolCall.name];
    if (!handler) return fail(`There is no tool ${toolCall.name}. The tools are: ${Object.keys(handlers).join(", ")}.`);
    if (toolCall.argumentError) return fail(toolCall.argumentError);
    return handler(toolContext, toolCall.arguments);
  };


  // The first request of a chat sets the context. A later change is a message to the model.
  const noteContextChange = () => {
    const before = toldContext.current;
    toldContext.current = latestContext.current;
    if (before === undefined || before === latestContext.current) return;
    conversation.current.push({ role: "user", content: CONTEXT_CHANGED });
    show("applied", CONTEXT_LINE);
  };

  // What changed in the tree since the model last knew it. Its own calls are known to it, so a
  // round takes the tree in after them.
  const findTreeChanges = () => {
    const before = seenTree.current;
    const now = snapshotOf(latest.current.tree);
    seenTree.current = now;
    const changes = before && treeChanges(toolContext, before, now);
    if (changes) untoldChanges.current.push(changes);
  };
  const noteTreeChanges = () => {
    findTreeChanges();
    if (untoldChanges.current.length === 0) return;
    conversation.current.push({ role: "user", content: treeChangedNote(untoldChanges.current) });
    toldChanges.current.push(...untoldChanges.current);
    untoldChanges.current = [];
  };

  const runLoop = async (mine: number) => {
    const current = () => generation.current === mine;

    // Stop ends the wait for the model at once; the late reply is dropped.
    const stopping = new Promise<"stopped">((resolve) => {
      stopSignal.current = () => resolve("stopped");
    });

    let failedInARow = 0;
    // The outer node of each add in the run, for the check after the settings.
    const built: string[] = [];
    let captured = false;
    for (;;) {
      noteContextChange();
      noteTreeChanges();
      const outline = buildContext(toolContext);
      devLog("request", { context: outline, messages: [...conversation.current] });
      const reply = await Promise.race([ask(page, [...conversation.current], outline), stopping]);
      devLog("reply", reply);
      if (reply === "stopped") return show("error", STOPPED);
      if (!current()) return;
      if (reply.kind !== "error" && reply.promptTokens !== undefined) {
        setContextTokens(reply.promptTokens);
        record("Model reply", `${reply.promptTokens} tokens read`);
      }
      if (reply.kind !== "error") {
        setInputTokens((total) => total + (reply.promptTokens ?? 0));
        setOutputTokens((total) => total + (reply.completionTokens ?? 0));
      }

      if (reply.kind === "error") return show("error", reply.error);
      if (reply.kind === "text" && looksLikeToolCall(reply.text)) {
        return show("error", "The assistant wrote a tool call as text, so nothing was changed by it. Try the request again.");
      }
      if (reply.kind === "text") {
        conversation.current.push({ role: "assistant", content: reply.text });
        return show("assistant", reply.text);
      }

      conversation.current.push({ role: "assistant", content: "", toolCalls: reply.calls });
      // The images of a capture follow the results of all the calls of the round.
      const captures: Capture[] = [];
      // Each create hint goes once into a round, with the first add of its element type.
      const hinted = new Set<string>();
      let ends = false;
      for (const [index, toolCall] of reply.calls.entries()) {
        findTreeChanges();
        // Every call needs a result, or the next request would be invalid.
        const outcome = stopped.current ? fail("The author stopped the assistant.") : await apply(toolCall);
        devLog(`call ${toolCall.name}`, { arguments: toolCall.arguments, outcome });
        if (!current()) return;
        const hints: string[] = [];
        for (const id of outcome.ok ? (outcome.added ?? []) : []) {
          const hint = builder.elementById(id)?.agentCreateHint;
          if (hint && !hinted.has(id)) hints.push(hint);
          hinted.add(id);
        }
        if (outcome.ok && outcome.node && ADDS.includes(toolCall.name)) built.push(outcome.node);
        if (outcome.ok && outcome.ends) ends = true;
        const check = () => {
          const targets = checkTargets(toolContext, built, reply.calls);
          return captured ? recheckHint(targets) : checkHint(targets);
        };
        const result = toolResult(outcome, stepHint(reply.calls, index, check), hints);
        record(`Tool call ${toolCall.name}`, toolCall.arguments);
        record("Tool result", result);
        failedInARow = outcome.ok ? 0 : failedInARow + 1;
        conversation.current.push({
          role: "tool",
          toolCallId: toolCall.id,
          content: JSON.stringify(result),
        });
        if (outcome.ok) {
          if (outcome.capture) {
            captured = true;
            captures.push(outcome.capture);
            record("Capture", [outcome.lines[0]?.text ?? "", ...outcome.capture.images.map(() => "[image]")].join("\n"));
          }
          for (const line of outcome.lines) show("applied", line.text, line);
          for (const problem of outcome.problems ?? []) show("rejected", problem);
        } else if (!stopped.current) {
          show("rejected", outcome.error);
        }
        await settle();
        if (!current()) return;
        seenTree.current = snapshotOf(latest.current.tree);
      }

      if (captures.length > 0) {
        for (const { of, images, outlines } of captures) {
          const legend = outlines ? ` Outlines: ${outlines}.` : "";
          conversation.current.push({
            role: "user",
            content: `Capture ${++captureCount.current} of ${of}.${legend}`,
            images,
            capture: true,
          });
        }
        conversation.current = withNewestCaptures(conversation.current);
      }

      if (stopped.current) return show("error", STOPPED);
      if (failedInARow >= MAX_FAILED_CALLS) {
        return show("error", `The assistant failed ${failedInARow} calls in a row and was stopped. Say the request in other words, or press Retry.`);
      }
      if (ends) {
        closedByAuthor.current = true;
        return;
      }
    }
  };

  // Without a request, the run sends the same conversation again.
  const run = async (request?: string, images: string[] = []) => {
    const mine = generation.current;
    active.current = true;
    stopped.current = false;
    closedByAuthor.current = false;
    setCanRetry(false);
    // Before the message of the author, so the model reads the change first.
    noteContextChange();
    noteTreeChanges();
    if (request || images.length > 0) {
      show("user", request ?? "", images.length > 0 ? { images } : {});
      // New images replace the older ones. A follow-up with only text keeps them.
      if (images.length > 0) conversation.current = withoutUserImages(conversation.current);
      conversation.current.push({ role: "user", content: request ?? "", ...(images.length > 0 && { images }) });
    }
    setRunning(true);
    try {
      await runLoop(mine);
    } finally {
      if (generation.current === mine) {
        active.current = false;
        setRunning(false);
        setCanRetry(!closedByAuthor.current && unanswered(conversation.current));
      }
    }
  };

  const send = useCallback(
    async (text: string, images: string[] = []) => {
      const request = text.trim();
      if ((!request && images.length === 0) || active.current) return;
      await run(request, images);
    },
    // run reads everything through refs, apart from these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ask, page, show]
  );

  const notify = useCallback((text: string) => show("error", text), [show]);

  const retry = useCallback(
    async () => {
      if (active.current || closedByAuthor.current || !unanswered(conversation.current)) return;
      await run();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ask, page, show]
  );

  const stop = useCallback(() => {
    stopped.current = true;
    endAuthorWait.current?.();
    stopSignal.current?.();
  }, []);

  const openNode = useCallback(({ node: key, setting, viewport }: ChatLink) => {
    if (!key || !latest.current.nodeByKey(key)) return;
    // The change may be for another viewport than the one on show.
    if (viewport) latest.current.setActiveViewport(viewport);
    latest.current.select(key, setting);
    // The canvas has the new width after two frames. Nothing scrolls when the box is in view.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => boxOf(key)?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "smooth" }))
    );
  }, []);

  const acceptImage = useCallback(() => imageChoice.current?.use(), []);
  const tryAgain = useCallback(() => imageChoice.current?.again(), []);
  const discardImage = useCallback((reason?: string) => imageChoice.current?.discard(reason?.trim() || undefined), []);

  const clear = useCallback(() => {
    generation.current++;
    endAuthorWait.current?.();
    mediaAliases.current = new Aliases<number>("m");
    described.current.clear();
    closedByAuthor.current = false;
    active.current = false;
    conversation.current = [];
    toldContext.current = undefined;
    seenTree.current = undefined;
    untoldChanges.current = [];
    toldChanges.current = [];
    captureCount.current = 0;
    aliases.current = new Aliases<string>("n");
    setLines([]);
    setRunning(false);
    setCanRetry(false);
    setContextTokens(undefined);
    setInputTokens(0);
    setOutputTokens(0);
    transcript.current = [];
  }, []);

  const exportChat = useCallback(() => transcript.current.join("\n\n"), []);

  return {
    lines,
    running,
    exportChat,
    contextTokens,
    inputTokens,
    outputTokens,
    pickRequest,
    imageReview,
    authorQuestion,
    resultCheck,
    openNode,
    acceptImage,
    tryAgain,
    discardImage,
    canRetry,
    send,
    notify,
    retry,
    stop,
    clear,
  };
}