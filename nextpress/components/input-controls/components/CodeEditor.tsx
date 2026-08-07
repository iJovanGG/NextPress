"use client";

import { emptiedValue } from "../emptyOf";
import { useEffect, useMemo, useRef } from "react";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxHighlighting, type HighlightStyle } from "@codemirror/language";
import { Compartment, EditorState, type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  keymap,
  lineNumbers,
  placeholder as placeholderText,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import {
  compileHighlightRules,
  controlHook,
  highlightRanges,
  inputClasses,
  type ControlStyleType,
  type ControlType,
  type HtmlControlConfig,
  type HtmlHighlightRule,
} from "../types";

const FONT_SIZE: Record<ControlStyleType, number> = { compact: 12, regular: 14 };
const LINE_HEIGHT = 1.5;

function editorTheme(fontSize: number): Extension {
  return EditorView.theme({
    // Inherited down from the input box, so the sticky gutter covers the code
    // that scrolls under it, in light and dark mode alike.
    "&": { height: "100%", fontSize: `${fontSize}px`, backgroundColor: "inherit" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": {
      backgroundColor: "inherit",
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      lineHeight: `${LINE_HEIGHT}`,
    },
    ".cm-content": { caretColor: "currentColor" },
    ".cm-cursor": { borderLeftColor: "currentColor" },
    ".cm-gutters": {
      backgroundColor: "inherit",
      color: "var(--color-gray-400)",
      borderRight: "1px solid color-mix(in srgb, var(--color-gray-400) 30%, transparent)",
    },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "color-mix(in srgb, var(--color-primary) 30%, transparent)",
    },
    // Forced on the descendants too, so a rule wins over a syntax colour
    // whichever span ends up inside the other.
    ".cm-np-rule, .cm-np-rule *": {
      color: "var(--np-rule-color) !important",
      fontWeight: "var(--np-rule-weight)",
    },
  });
}

function ruleHighlighter(rules: HtmlHighlightRule[]): Extension {
  const compiled = compileHighlightRules(rules);
  if (compiled.length === 0) return [];

  const marks = new Map(
    compiled.map(({ rule }) => [
      rule,
      Decoration.mark({
        class: "cm-np-rule",
        attributes: {
          style: `--np-rule-color:${rule.color};--np-rule-weight:${rule.bold ? 700 : "inherit"}`,
        },
      }),
    ])
  );

  // Only the visible text is scanned, so a long document stays cheap.
  function build(view: EditorView): DecorationSet {
    const ranges: Range<Decoration>[] = [];
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.doc.sliceString(from, to);
      for (const range of highlightRanges(text, compiled, from)) {
        ranges.push(marks.get(range.rule)!.range(range.from, range.to));
      }
    }
    return Decoration.set(ranges, true);
  }

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) this.decorations = build(update.view);
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );
}

function limitLength(maxLength: number | undefined): Extension {
  return maxLength === undefined
    ? []
    : EditorState.changeFilter.of((tr) => tr.newDoc.length <= maxLength);
}

// What a code control passes: its own config, its language and any other
// extension that never changes.
export type CodeEditorProps = Omit<HtmlControlConfig, "type"> & {
  type: ControlType;
  extensions: Extension;
  colours: HighlightStyle;
  // Rewrites pasted text before it is inserted; typed text is untouched.
  pasteFilter?: (text: string) => string;
};

// A CodeMirror editor that posts its text in a hidden input. The code controls
// (html, css) each give it their language and colours.
export default function CodeEditor({
  type,
  extensions,
  colours,
  pasteFilter,
  name,
  id,
  value,
  default: fallback,
  placeholder,
  disabled,
  styleType,
  rows,
  maxLength,
  highlights,
  onChange,
}: CodeEditorProps) {
  const current = value ?? fallback ?? "";
  const fontSize = FONT_SIZE[styleType ?? "regular"];

  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // The editor is built once, so its listener reads the latest onChange here.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Created once per editor, reconfigured when their props change.
  const compartments = useMemo(
    () => ({
      highlights: new Compartment(),
      editable: new Compartment(),
      placeholder: new Compartment(),
      maxLength: new Compartment(),
    }),
    []
  );

  // Compared as JSON: a caller passing a fresh array each render must not
  // rebuild the decorations on every keystroke.
  const highlightsKey = JSON.stringify(highlights ?? []);

  useEffect(() => {
    if (!host.current) return;

    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: current,
        extensions: [
          lineNumbers(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          extensions,
          pasteFilter ? EditorView.clipboardInputFilter.of(pasteFilter) : [],
          syntaxHighlighting(colours),
          editorTheme(fontSize),
          compartments.highlights.of(ruleHighlighter(highlights ?? [])),
          compartments.editable.of(EditorView.editable.of(!disabled)),
          compartments.placeholder.of(placeholder ? placeholderText(placeholder) : []),
          compartments.maxLength.of(limitLength(maxLength)),
          EditorView.contentAttributes.of(id ? { id } : {}),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const text = update.state.doc.toString();
            onChangeRef.current(text === "" ? emptiedValue({ type }, fallback) : text);
          }),
        ],
      }),
    });
    view.current = editor;

    return () => {
      editor.destroy();
      view.current = null;
    };
    // Built once; the effects below keep it in step with later props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A value set from outside, such as a reset, replaces the document.
  useEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.doc.toString() === current) return;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: current } });
  }, [current]);

  useEffect(() => {
    view.current?.dispatch({
      effects: compartments.highlights.reconfigure(ruleHighlighter(highlights ?? [])),
    });
    // highlightsKey stands for highlights.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightsKey, compartments]);

  useEffect(() => {
    view.current?.dispatch({
      effects: [
        compartments.editable.reconfigure(EditorView.editable.of(!disabled)),
        compartments.placeholder.reconfigure(placeholder ? placeholderText(placeholder) : []),
        compartments.maxLength.reconfigure(limitLength(maxLength)),
      ],
    });
  }, [disabled, placeholder, maxLength, compartments]);

  return (
    <div
      className={`${controlHook(styleType, type)} ${inputClasses(styleType)} resize-y overflow-hidden !p-0`}
      style={{ height: `${Math.round((rows ?? 12) * fontSize * LINE_HEIGHT) + 8}px` }}
    >
      <input type="hidden" name={name} value={current} />
      <div ref={host} className="h-full bg-inherit" />
    </div>
  );
}
