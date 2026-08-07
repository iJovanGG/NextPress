"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { CloseIcon, GearIcon, PaperclipIcon, SendIcon, SparklesIcon } from "NextPress/cpanel-components/icons";
import FilePickerModal from "NextPress/components/input-controls/components/FilePickerModal";
import GalleryModal from "NextPress/components/input-controls/components/GalleryModal";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import { askAssistant } from "../assistantActions";
import { useAssistant, type ChatLine } from "../hooks/useAssistant";
import type { BuilderManager } from "../hooks/useBuilderManager";
import type { AssistantPage } from "../assistant/types";
import { isRasterImage, MAX_IMAGES } from "../assistant/imageSize";
import { prepareImage } from "../assistant/prepareImage";
import { writeAssistantChoice, type AssistantModels } from "../assistant/assistantChoice";

const LINE_STYLE: Record<ChatLine["kind"], string> = {
  user: "ml-8 self-end rounded-lg bg-brand-500 px-3 py-2 text-white",
  assistant: "mr-8 self-start rounded-lg bg-gray-100 px-3 py-2 text-gray-800 dark:bg-white/5 dark:text-gray-100",
  applied: "self-start px-1 text-xs text-gray-500 dark:text-gray-400",
  rejected: "self-start px-1 text-xs italic text-gray-500 dark:text-gray-400",
  error: "self-start px-1 text-xs italic text-gray-500 dark:text-gray-400",
  note: "self-center rounded-full bg-green-50 px-3 py-1 text-xs text-green-700 dark:bg-green-500/10 dark:text-green-400",
};

const PRIMARY_BUTTON = "rounded-lg bg-brand-500 px-3 py-1 text-xs font-medium text-white hover:bg-brand-600";
const SECONDARY_BUTTON =
  "rounded-lg border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5";
// The buttons beside the message box: a square that stays at the foot of a tall box.
const ICON_BUTTON = "flex size-10 shrink-0 items-center justify-center self-end rounded-lg";
const MENU_ITEM = "px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5";
const SELECT =
  "rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const NO_TYPES: string[] = [];
const NO_FILES: PickedMedia[] = [];

// The chat in the lower-right corner. All of its behavior is in useAssistant.
export default function BuilderAssistant({
  builder,
  page,
  models,
  simulatedContext,
}: {
  builder: BuilderManager;
  page: AssistantPage;
  // Names the simulated context of the builder. When it changes, the assistant is told.
  simulatedContext?: string;
  // The model lists of the server env and the choice in use, for the settings.
  models?: AssistantModels;
}) {
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [model, setModel] = useState(models?.model);
  // An empty string is the Default entry, which sends no reasoning effort.
  const [effort, setEffort] = useState(models?.effort ?? "");
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [attached, setAttached] = useState<string[]>([]);
  // The image of a chat line that shows at full size.
  const [zoomed, setZoomed] = useState<string>();
  // Files wait in line, so the thumbnails keep the order of the pastes and the limit holds.
  const preparing = useRef<Promise<void>>(Promise.resolve());
  const [busy, setBusy] = useState(0);
  // The images behind `attached`, read inside the queue where state would be stale.
  const held = useRef<string[]>([]);
  const assistant = useAssistant(builder, askAssistant, page, simulatedContext);
  const end = useRef<HTMLDivElement>(null);

  const setHeld = (images: string[]) => {
    held.current = images;
    setAttached(images);
  };

  const addFiles = (files: File[]) => {
    setBusy((count) => count + 1);
    preparing.current = preparing.current
      .then(async () => {
        for (const file of files) {
          if (!isRasterImage(file.type)) {
            assistant.notify(`${file.name} is not a raster image.`);
          } else if (held.current.length >= MAX_IMAGES) {
            assistant.notify(`A message holds a maximum of ${MAX_IMAGES} images.`);
          } else {
            try {
              setHeld([...held.current, await prepareImage(file)]);
            } catch (error) {
              assistant.notify(error instanceof Error ? error.message : `${file.name} could not be read.`);
            }
          }
        }
      })
      .finally(() => setBusy((count) => count - 1));
  };

  const removeImage = (index: number) => setHeld(held.current.filter((_, at) => at !== index));

  const onPaste = (event: ClipboardEvent) => {
    const images = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) return;
    event.preventDefault();
    void addFiles(images);
  };

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [assistant.lines, assistant.running, open]);

  // A press outside the gear and the menu closes the menu.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  // The gear closes the settings when they are open, and otherwise opens or closes the menu.
  const toggleMenu = () => {
    if (settingsOpen) setSettingsOpen(false);
    else setMenuOpen(!menuOpen);
  };

  const copyChat = async () => {
    try {
      await navigator.clipboard.writeText(assistant.exportChat());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The clipboard can be blocked; nothing else to do.
    }
  };

  // While the assistant waits for an answer, the typed text is that answer. Images stay attached.
  const waiting = assistant.authorQuestion ?? assistant.resultCheck;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (waiting && draft.trim()) {
      if (assistant.authorQuestion) assistant.authorQuestion.answer(draft);
      else assistant.resultCheck?.notSatisfied(draft);
      setDraft("");
      return;
    }
    if (assistant.running || busy > 0 || (!draft.trim() && attached.length === 0)) return;
    void assistant.send(draft, attached);
    setDraft("");
    setHeld([]);
  };

  // Enter sends, and Shift+Enter starts a new line. A key that confirms an IME composition is left alone.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    submit(event);
  };

  // The box grows with its text, up to its maximum height.
  useEffect(() => {
    const box = field.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [draft, open]);

  const clearChat = () => {
    assistant.clear();
    setHeld([]);
    setMenuOpen(false);
  };

  const efforts = models?.efforts ?? [];

  // The server reads the cookie on each request, so the next request uses the new choice.
  const choose = (chosen: { model?: string; effort: string }) => {
    setModel(chosen.model);
    setEffort(chosen.effort);
    writeAssistantChoice({ model: chosen.model, ...(efforts.length > 0 && { effort: chosen.effort }) });
  };

  const hasSettings = (models?.models.length ?? 0) > 1 || efforts.length > 0;

  return (
    <div data-builder-ui="" className="fixed right-6 bottom-6 z-40 flex flex-col items-end gap-3">
      {open && (
        <section
          aria-label="Assistant"
          className="flex h-[640px] max-h-[calc(100vh-6rem)] w-[440px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
        >
          <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <h2 className="text-sm font-semibold text-gray-800 dark:text-white">Assistant</h2>
            <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
              {assistant.contextTokens !== undefined && (
                <span title="Size of the conversation in the last reply">
                  {assistant.contextTokens.toLocaleString("en-US")} ctx
                </span>
              )}
              {assistant.inputTokens + assistant.outputTokens > 0 && (
                <span title="Tokens that the replies of this chat read (in) and wrote (out) so far">
                  {assistant.inputTokens.toLocaleString("en-US")} in · {assistant.outputTokens.toLocaleString("en-US")} out
                </span>
              )}
              <div ref={menu} className="relative">
                <button
                  type="button"
                  onClick={toggleMenu}
                  aria-label="Assistant menu"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen || settingsOpen}
                  className="flex hover:text-gray-800 dark:hover:text-white"
                >
                  <GearIcon className="size-4" />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute top-full right-0 z-20 mt-2 flex w-44 flex-col rounded-lg border border-gray-200 bg-white py-1 text-sm text-gray-700 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300"
                  >
                    <button type="button" role="menuitem" onClick={() => void copyChat()} className={MENU_ITEM}>
                      {copied ? "Copied" : "Copy chat"}
                    </button>
                    <button type="button" role="menuitem" onClick={clearChat} className={MENU_ITEM}>
                      Clear chat
                    </button>
                    {hasSettings && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setSettingsOpen(true);
                        }}
                        className={MENU_ITEM}
                      >
                        Model and effort
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 flex-col">
            {/* Over the chat, so the conversation, the draft and the images stay as they are. */}
            {settingsOpen && (
              <div className="absolute inset-0 z-10 flex flex-col gap-4 bg-white p-4 text-sm dark:bg-gray-900">
                <label className="flex flex-col gap-1 text-gray-700 dark:text-gray-300">
                  Model
                  <select
                    value={model}
                    onChange={(event) => choose({ model: event.target.value, effort })}
                    className={SELECT}
                  >
                    {models?.models.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                {efforts.length > 0 && (
                  <label className="flex flex-col gap-1 text-gray-700 dark:text-gray-300">
                    Effort
                    <select
                      value={effort}
                      onChange={(event) => choose({ model, effort: event.target.value })}
                      className={SELECT}
                    >
                      <option value="">Default</option>
                      {efforts.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button type="button" onClick={() => setSettingsOpen(false)} className={`${SECONDARY_BUTTON} self-start`}>
                  Back
                </button>
              </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4 text-sm">
              {assistant.lines.map((line) => (
                <p key={line.id} className={`whitespace-pre-wrap ${LINE_STYLE[line.kind]}`}>
                  {line.images && (
                    <span className="mb-1 flex flex-wrap gap-1">
                      {line.images.map((image, index) => (
                        <button key={index} type="button" onClick={() => setZoomed(image)} className="cursor-zoom-in">
                          {/* A data URL of a sent image, not a stored file. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={image}
                            alt={`${line.kind === "user" ? "Sent" : "Capture"} image ${index + 1}`}
                            className="max-h-20 rounded"
                          />
                        </button>
                      ))}
                    </span>
                  )}
                  {line.node ? (
                    <button
                      type="button"
                      onClick={() => assistant.openNode(line)}
                      className="cursor-pointer text-left underline decoration-dotted underline-offset-2 hover:text-brand-500"
                    >
                      {line.text}
                    </button>
                  ) : (
                    line.text
                  )}
                </p>
              ))}
              {assistant.canRetry && !assistant.running && (
                <button
                  type="button"
                  onClick={() => void assistant.retry()}
                  className="self-start rounded-lg border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                >
                  Retry
                </button>
              )}
              {assistant.imageReview?.status === "generating" && (
                <p role="status" className="self-start text-gray-500 dark:text-gray-400">
                  Generating image…
                </p>
              )}
              {assistant.imageReview?.status === "ready" && (
                <div className="flex flex-col gap-2 self-start">
                  {/* A data URL of the generated image, not a stored file. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/png;base64,${assistant.imageReview.image}`}
                    alt="The generated image"
                    className="max-h-64 rounded-lg border border-gray-200 object-contain dark:border-gray-800"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={assistant.acceptImage} className={PRIMARY_BUTTON}>
                      Use
                    </button>
                    <button type="button" onClick={assistant.tryAgain} className={SECONDARY_BUTTON}>
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        assistant.discardImage(draft);
                        setDraft("");
                      }}
                      className={SECONDARY_BUTTON}
                    >
                      Discard
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    To say why, type it below before you press Discard.
                  </p>
                </div>
              )}
              {assistant.authorQuestion && (
                <div className="flex flex-wrap gap-2 self-start">
                  {assistant.authorQuestion.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => assistant.authorQuestion?.answer(option)}
                      className={SECONDARY_BUTTON}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}
              {assistant.resultCheck && (
                <div className="flex flex-col gap-2 self-start">
                  <div className="flex gap-2">
                    <button type="button" onClick={assistant.resultCheck.satisfied} className={PRIMARY_BUTTON}>
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        assistant.resultCheck?.notSatisfied(draft);
                        setDraft("");
                      }}
                      className={SECONDARY_BUTTON}
                    >
                      No
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    To say what is wrong, type it below before you press No.
                  </p>
                </div>
              )}
              {assistant.running && !assistant.imageReview && !waiting && (
                <p role="status" className="self-start text-gray-500 dark:text-gray-400">
                  Thinking…
                </p>
              )}
              <div ref={end} />
            </div>

            {attached.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-gray-200 px-3 pt-3 dark:border-gray-800">
                {attached.map((image, index) => (
                  <div key={index} className="relative">
                    {/* A data URL of an attached image, not a stored file. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image} alt={`Attached image ${index + 1}`} className="h-14 rounded border border-gray-200 dark:border-gray-700" />
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      aria-label="Remove image"
                      className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-gray-800 text-xs leading-none text-white hover:bg-gray-600"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={submit}
              className={`flex gap-2 p-3 ${attached.length > 0 ? "" : "border-t border-gray-200 dark:border-gray-800"}`}
            >
              <label
                title="Attach images"
                className={`${ICON_BUTTON} cursor-pointer border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5`}
              >
                <PaperclipIcon className="size-5" />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  aria-label="Attach images"
                  className="sr-only"
                  onChange={(event) => {
                    void addFiles([...(event.target.files ?? [])]);
                    event.target.value = "";
                  }}
                />
              </label>
              <textarea
                ref={field}
                rows={1}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                placeholder="Ask the assistant…"
                aria-label="Message"
                className="max-h-40 min-w-0 flex-1 resize-none rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white"
              />
              {(!assistant.running || waiting) && (
                <button
                  type="submit"
                  aria-label="Send"
                  title="Send"
                  disabled={waiting ? !draft.trim() : busy > 0 || (!draft.trim() && attached.length === 0)}
                  className={`${ICON_BUTTON} bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50`}
                >
                  <SendIcon className="size-5" />
                </button>
              )}
              {assistant.running && (
                <button
                  type="button"
                  onClick={assistant.stop}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                >
                  Stop
                </button>
              )}
            </form>
          </div>
        </section>
      )}

      {zoomed && (
        <button
          type="button"
          onClick={() => setZoomed(undefined)}
          aria-label="Close the image"
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/80 p-6"
        >
          {/* A data URL of a chat image, not a stored file. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoomed} alt="Full size image" className="max-h-full max-w-full object-contain" />
        </button>
      )}

      {assistant.pickRequest &&
        (assistant.pickRequest.multiple ? (
          <GalleryModal
            open
            mediaTypes={NO_TYPES}
            value={NO_FILES}
            onApply={(picked) => assistant.pickRequest?.pick(picked ?? [])}
            onClose={() => assistant.pickRequest?.close()}
          />
        ) : (
          <FilePickerModal
            open
            mediaTypes={NO_TYPES}
            onPick={(picked) => assistant.pickRequest?.pick([picked])}
            onClose={() => assistant.pickRequest?.close()}
          />
        ))}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close the assistant" : "Open the assistant"}
        aria-expanded={open}
        className="flex size-12 items-center justify-center rounded-full bg-brand-500 text-white shadow-theme-lg hover:bg-brand-600"
      >
        {open ? <CloseIcon className="size-6" /> : <SparklesIcon className="size-6" />}
      </button>
    </div>
  );
}
