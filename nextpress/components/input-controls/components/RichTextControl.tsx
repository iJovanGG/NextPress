"use client";

import { emptiedValue, jsonFieldValue } from "../emptyOf";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ALIGN_CLASSES,
  coerceRichText,
  domToRichText,
  isSafeHref,
  richTextNodesToPlainText,
  richTextToHtml,
} from "NextPress/components/input-controls/richtext";
import { controlHook, type RichTextControlConfig } from "../types";

// document.execCommand is deprecated but remains the only practical way to do
// contentEditable formatting without pulling in an editor library: every browser
// still implements it, and hand-rolling Range/Selection manipulation for six
// commands is markedly more code and more edge cases. Revisit if a real editor
// dependency ever lands.
function exec(command: string, value?: string) {
  document.execCommand(command, false, value);
}

const BLOCK_FORMATS = [
  { value: "p", label: "Paragraph" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "h4", label: "Heading 4" },
  { value: "blockquote", label: "Quote" },
] as const;

const ALIGNMENTS = [
  { command: "justifyLeft", className: "np-align-left", label: "Align left", icon: "M2 3h12v2H2zM2 7h8v2H2zM2 11h12v2H2z" },
  { command: "justifyCenter", className: "np-align-center", label: "Align center", icon: "M2 3h12v2H2zM4 7h8v2H4zM2 11h12v2H2z" },
  { command: "justifyRight", className: "np-align-right", label: "Align right", icon: "M2 3h12v2H2zM6 7h8v2H6zM2 11h12v2H2z" },
  { command: "justifyFull", className: "np-align-justify", label: "Justify", icon: "M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z" },
] as const;

const buttonClasses =
  "flex size-6 items-center justify-center rounded text-gray-600 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700";

function ToolbarButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // The editor loses its selection the moment another element takes focus,
      // so the button must never become the focused element.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={buttonClasses}
    >
      {children}
    </button>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
      <path d={path} />
    </svg>
  );
}

export default function RichTextControl({
  name,
  id,
  value,
  default: fallback,
  placeholder,
  styleType,
  minHeight,
  maxLength,
  onChange,
}: RichTextControlConfig) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [blockFormat, setBlockFormat] = useState("p");
  const [expanded, setExpanded] = useState(false);
  const [linkHref, setLinkHref] = useState("");
  const savedRange = useRef<Range | null>(null);

  // The stored value is a node tree; the editing surface speaks DOM, so it is
  // serialized only to write into contentEditable -- never to store.
  const html = useMemo(() => richTextToHtml(coerceRichText(value ?? fallback)),
    [value, fallback]
  );

  // Writing innerHTML destroys the caret, so this only runs when the editor is
  // NOT being typed in. While it has focus the two are expected to differ --
  // the browser emits <div><br></div> for Enter and the sanitizer normalizes it
  // to <p><br></p>, so a plain inequality check would rewrite the DOM on every
  // keystroke and throw the caret back to the start. External changes (another
  // element selected, an undo) all arrive while the editor is unfocused.
  // `expanded` is a dependency because toggling it unmounts the editor and
  // mounts a fresh one inside (or outside) the modal: the new node starts empty,
  // and `html` alone has not changed, so keying on it only would leave the
  // expanded editor blank.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (document.activeElement === editor) return;
    if (editor.innerHTML === html) return;

    editor.innerHTML = html;
  }, [html, expanded]);

  // Focus follows the editor across the toggle, so typing continues where the
  // author left off instead of silently going nowhere.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;

    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // Only on toggle -- refocusing on every value change would fight the caret.
  }, [expanded]);

  // Typing commits on a timer, not per keystroke: every commit walks the whole
  // editor DOM and re-renders the canvas subtree, which is wasted work between
  // characters. Toolbar actions and blur call commit() directly so their result
  // is immediate.
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commit = () => {
    const editor = editorRef.current;
    if (!editor) return;

    if (commitTimer.current) {
      clearTimeout(commitTimer.current);
      commitTimer.current = null;
    }

    const clean = domToRichText(editor);

    if (maxLength !== undefined) {
      // Counted against text, not markup, so bolding a word cannot push an
      // author over the limit.
      if (richTextNodesToPlainText(clean).length > maxLength) return;
    }

    // An empty editor stores nothing. contentEditable leaves a lone <br> or an
    // empty block behind after the last character is deleted, so those count as
    // empty too rather than being saved as content. With a default, empty stores [], so the default does not come back.
    const empty = richTextNodesToPlainText(clean).trim() === "";
    onChange(empty ? emptiedValue({ type: "richtext" }, fallback) : clean);
  };

  const commitSoon = () => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
    commitTimer.current = setTimeout(commit, 300);
  };

  // A pending timer must not outlive the editor (panel closed, modal toggled).
  useEffect(() => {
    return () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
    };
  }, []);

  const runCommand = (command: string, argument?: string) => {
    editorRef.current?.focus();
    exec(command, argument);
    commit();
  };

  // A <select> keeps keyboard focus after a change, so the caret has to be put
  // back inside the editor before formatBlock has anything to act on.
  const applyBlockFormat = (format: string) => {
    setBlockFormat(format);

    const editor = editorRef.current;
    if (!editor) return;

    editor.focus();
    restoreSelection();
    exec("formatBlock", format);
    commit();
  };

  // execCommand needs a selection inside the editor. Focusing alone does not
  // restore one after the dropdown took focus, so put the caret back.
  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return;

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const current = selection.getRangeAt(0);
      if (editor.contains(current.commonAncestorContainer)) return;
    }

    const range = savedRange.current;
    if (range && editor.contains(range.commonAncestorContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }

    // Nothing usable saved: put the caret at the end of the content.
    const fallback = document.createRange();
    fallback.selectNodeContents(editor);
    fallback.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(fallback);
  };

  const applyAlign = (command: string, className: string) => {
    editorRef.current?.focus();
    exec(command);

    // execCommand's alignment writes an inline style, which the sanitizer
    // strips. Convert it to the allow-listed class on the affected block.
    const selection = window.getSelection();
    let node = selection?.anchorNode ?? null;
    while (node && node !== editorRef.current) {
      // An inline element (a link, bold text) ignores text-align, so the class goes on the block around it.
      if (node.nodeType === Node.ELEMENT_NODE && getComputedStyle(node as HTMLElement).display !== "inline") {
        const element = node as HTMLElement;
        element.style.removeProperty("text-align");
        for (const name of ALIGN_CLASSES) element.classList.remove(name);
        element.classList.add(className);
        break;
      }
      node = node.parentNode;
    }
    commit();
  };

  // Keeps the last in-editor caret position so the toolbar can put it back after
  // a control (the format <select>) has taken focus away.
  const rememberSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRange.current = range.cloneRange();
      setBlockFormat(currentBlockFormat());
    }
  };

  // Which BLOCK_FORMATS entry the caret currently sits in, so the dropdown shows
  // the real state instead of drifting out of sync with the content.
  const currentBlockFormat = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return "p";

    let node: Node | null = selection.getRangeAt(0).commonAncestorContainer;
    while (node && node !== editor) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = (node as Element).tagName.toLowerCase();
        if (BLOCK_FORMATS.some((format) => format.value === tag)) return tag;
      }
      node = node.parentNode;
    }
    return "p";
  };

  const openLink = () => {
    const selection = window.getSelection();
    savedRange.current =
      selection && selection.rangeCount > 0
        ? selection.getRangeAt(0).cloneRange()
        : null;
    setLinkHref("");
    setLinkOpen(true);
  };

  const applyLink = () => {
    const href = linkHref.trim();
    setLinkOpen(false);
    if (!href || !isSafeHref(href)) return;

    const editor = editorRef.current;
    if (!editor) return;

    // Focusing the editor saves the caret over this range, so read the range first and put it back.
    const range = savedRange.current;
    editor.focus();
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    exec("createLink", href);
    commit();
  };

  // One editing surface, rendered either inline or inside the modal. The same
  // editorRef backs both, so every selection/caret path above works unchanged --
  // two separate contentEditable instances would each hold their own DOM and the
  // saved range would point into whichever was last mounted.
  const surface = (
    <div
      className={`${controlHook(styleType, "richtext")} flex min-h-0 flex-1 flex-col rounded border border-gray-300 dark:border-gray-700`}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-800">
        <select
          aria-label="Format"
          value={blockFormat}
          onChange={(event) => applyBlockFormat(event.target.value)}
          className="mr-1 rounded border border-gray-300 bg-white px-1 py-0.5 text-[11px] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
        >
          {BLOCK_FORMATS.map((format) => (
            <option key={format.value} value={format.value}>
              {format.label}
            </option>
          ))}
        </select>

        <ToolbarButton label="Bold" onClick={() => runCommand("bold")}>
          <span className="text-xs font-bold">B</span>
        </ToolbarButton>
        <ToolbarButton label="Italic" onClick={() => runCommand("italic")}>
          <span className="text-xs italic">I</span>
        </ToolbarButton>
        <ToolbarButton label="Underline" onClick={() => runCommand("underline")}>
          <span className="text-xs underline">U</span>
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-gray-300 dark:bg-gray-600" />

        <ToolbarButton
          label="Bulleted list"
          onClick={() => runCommand("insertUnorderedList")}
        >
          <Icon path="M2 4h1.5v1.5H2zM5 4h9v1.5H5zM2 7.25h1.5v1.5H2zM5 7.25h9v1.5H5zM2 10.5h1.5V12H2zM5 10.5h9V12H5z" />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          onClick={() => runCommand("insertOrderedList")}
        >
          <Icon path="M2 3h1v2.5H2zM5 4h9v1.5H5zM2 6.75h1.75v.75H2.75v.5h1v.75H2zM5 7.25h9v1.5H5zM2 10.25h1.75V13H2v-.75h1v-.5H2zM5 10.5h9V12H5z" />
        </ToolbarButton>

        <span className="mx-1 h-4 w-px bg-gray-300 dark:bg-gray-600" />

        {ALIGNMENTS.map((alignment) => (
          <ToolbarButton
            key={alignment.command}
            label={alignment.label}
            onClick={() => applyAlign(alignment.command, alignment.className)}
          >
            <Icon path={alignment.icon} />
          </ToolbarButton>
        ))}

        <span className="mx-1 h-4 w-px bg-gray-300 dark:bg-gray-600" />

        <ToolbarButton label="Insert link" onClick={openLink}>
          <Icon path="M6.5 9.5a2.5 2.5 0 0 1 0-3.54l2-2a2.5 2.5 0 0 1 3.54 3.54l-1 1-1.06-1.06 1-1a1 1 0 0 0-1.42-1.42l-2 2a1 1 0 0 0 0 1.42zM9.5 6.5a2.5 2.5 0 0 1 0 3.54l-2 2a2.5 2.5 0 0 1-3.54-3.54l1-1 1.06 1.06-1 1a1 1 0 1 0 1.42 1.42l2-2a1 1 0 0 0 0-1.42z" />
        </ToolbarButton>
        <ToolbarButton
          label="Remove link"
          onClick={() => runCommand("unlink")}
        >
          <span className="text-xs line-through">🔗</span>
        </ToolbarButton>
        <ToolbarButton
          label="Clear formatting"
          onClick={() => runCommand("removeFormat")}
        >
          <Icon path="M3.5 3h9v2h-3.2l-1.6 8H5.4l1.6-8H3.5z" />
        </ToolbarButton>

        <span className="ml-auto" />

        <ToolbarButton
          label={expanded ? "Close expanded editor" : "Expand editor"}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? (
            <Icon path="M9 2h1.5v2.5H13V6H9zM3 6V4.5h2.5V2H7v4zM7 10v4H5.5v-2.5H3V10zM13 10v1.5h-2.5V14H9v-4z" />
          ) : (
            <Icon path="M2 2h4.5v1.5H3.5V6H2zM9.5 2H14v4h-1.5V3.5H9.5zM2 10h1.5v2.5h3V14H2zM12.5 10H14v4H9.5v-1.5h3z" />
          )}
        </ToolbarButton>
      </div>

      {linkOpen && (
        <div className="flex items-center gap-1 border-b border-gray-200 p-1 dark:border-gray-700">
          <input
            autoFocus
            value={linkHref}
            placeholder="/page or https://example.com"
            onChange={(event) => setLinkHref(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyLink();
              }
              if (event.key === "Escape") setLinkOpen(false);
            }}
            className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[11px] text-gray-900 outline-none focus:border-primary dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
          />
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={applyLink}
            className="rounded bg-primary px-2 py-0.5 text-[11px] text-white hover:bg-primary"
          >
            Add
          </button>
        </div>
      )}

      <div
        ref={editorRef}
        id={id}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Rich text"
        data-placeholder={placeholder}
        onInput={() => {
          commitSoon();
          rememberSelection();
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;

          // Left alone, the browser continues the current block: Enter inside an
          // <h2> yields another heading (or a bare <div>, which the sanitizer
          // then rewrites -- moving the caret). A new line should start a fresh
          // paragraph, which is also what the format dropdown then reflects.
          const editor = editorRef.current;
          const selection = window.getSelection();
          if (!editor || !selection || selection.rangeCount === 0) return;

          const block = currentBlockFormat();
          if (block === "p" || block === "li") return;

          event.preventDefault();
          exec("insertParagraph");
          exec("formatBlock", "p");
          commit();
          rememberSelection();
        }}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onFocus={rememberSelection}
        // Strips markup at the source, so a Word paste never reaches the editor.
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData("text/plain");
          exec("insertText", text);
        }}
        style={expanded ? undefined : { minHeight: minHeight ?? 96 }}
        className={`np-richtext w-full overflow-y-auto px-2 py-1 text-gray-900 outline-none dark:text-gray-100 ${
          expanded ? "min-h-0 flex-1 text-sm" : "text-xs"
        }`}
      />
    </div>
  );

  const posted = <input type="hidden" name={name} value={jsonFieldValue({ type: "richtext" }, value)} />;

  if (!expanded) {
    return (
      <>
        {surface}
        {posted}
      </>
    );
  }

  // Portalled to the body: the settings panel is a 256px-wide `relative`
  // container, so a modal rendered in place would be clipped by it.
  return (
    <>
      {posted}
      {/* Keeps the field's own height stable in the panel while the editor is
          lifted out into the modal. */}
      <div
        style={{ minHeight: minHeight ?? 96 }}
        className="flex items-center justify-center rounded border border-dashed border-gray-300 text-[11px] text-gray-400 dark:border-gray-700"
      >
        Editing in expanded view
      </div>

      {createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rich text editor"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !linkOpen) setExpanded(false);
          }}
          className="fixed inset-0 z-72 flex items-center justify-center bg-gray-900/50 p-6 backdrop-blur-sm"
          onMouseDown={(event) => {
            // Only a click on the backdrop itself closes, so a drag that ends
            // outside the editor does not dismiss the work.
            if (event.target === event.currentTarget) setExpanded(false);
          }}
        >
          <div className="flex h-full max-h-[80vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-theme-xl dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-3 dark:border-gray-800">
              <span className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Rich text
              </span>
              <button
                type="button"
                aria-label="Close expanded editor"
                onClick={() => setExpanded(false)}
                className="flex size-8 items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
              >
                <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-current">
                  <path d="M4.7 3.3 8 6.6l3.3-3.3 1.4 1.4L9.4 8l3.3 3.3-1.4 1.4L8 9.4l-3.3 3.3-1.4-1.4L6.6 8 3.3 4.7z" />
                </svg>
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-6">{surface}</div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
