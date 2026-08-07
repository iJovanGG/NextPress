import { useEffect, useState } from "react";

const TYPE_DELAY = 90;
const DELETE_DELAY = 45;
const HOLD_DELAY = 1600;
const EMPTY_DELAY = 350;

// The same as the defaults in manifest.json: the builder does not store a default, so an untouched setting is missing.
const DEFAULT_CONTENT = "A CMS system for {target}";
const DEFAULT_REPLACEMENTS = ["creators", "developers", "teams"];

interface Typing {
  index: number;
  length: number;
  deleting: boolean;
}

function readReplacements(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_REPLACEMENTS;
  const texts = raw.map((item) => String(item?.replacementContent ?? ""));
  return texts.filter((text) => text !== "");
}

function nextTyping(typing: Typing, word: string, count: number): { delay: number; typing: Typing } {
  const { index, length, deleting } = typing;

  if (!deleting && length === word.length) {
    return { delay: HOLD_DELAY, typing: { index, length, deleting: true } };
  }
  if (deleting && length === 0) {
    return { delay: EMPTY_DELAY, typing: { index: (index + 1) % count, length: 0, deleting: false } };
  }
  if (deleting) {
    return { delay: DELETE_DELAY, typing: { index, length: length - 1, deleting } };
  }
  return { delay: TYPE_DELAY, typing: { index, length: length + 1, deleting } };
}

// The server and the first render show the first replacement in full, so the line has no gap.
export default function render({ settings = {} }: { settings?: Record<string, unknown> }) {
  const content = String(settings.content ?? DEFAULT_CONTENT);
  const replacements = readReplacements(settings.replacements);
  const [typing, setTyping] = useState<Typing>({ index: 0, length: replacements[0]?.length ?? 0, deleting: false });
  const word = replacements[typing.index % Math.max(replacements.length, 1)] ?? "";

  useEffect(() => {
    if (replacements.length < 2) return;
    const step = nextTyping(typing, word, replacements.length);
    const timer = setTimeout(() => setTyping(step.typing), step.delay);
    return () => clearTimeout(timer);
  }, [typing, word, replacements.length]);

  const typed = word.slice(0, typing.length);
  // The caret blinks while the word waits, full or empty, and stays solid while it types or deletes.
  const waiting = typing.deleting ? typing.length === 0 : typing.length === word.length;

  const lines = content.split("\n").map((line, lineIndex) => {
    const pieces = line.split("{target}");
    const children: (string | ReturnType<typeof renderTyped>)[] = [];
    pieces.forEach((piece, pieceIndex) => {
      if (pieceIndex > 0) children.push(renderTyped(typed, waiting, pieceIndex));
      children.push(piece);
    });
    return (
      <span key={lineIndex} className="np-hero-lead__line">
        {children}
      </span>
    );
  });

  return <h1 className="np-hero-lead">{lines}</h1>;
}

function renderTyped(text: string, waiting: boolean, key: number) {
  return (
    <span key={key} className="np-hero-lead__typed" data-waiting={waiting ? "" : undefined}>
      {text}
    </span>
  );
}
