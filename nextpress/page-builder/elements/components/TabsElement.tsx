"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { defaultTabIndex, groupItems, tabsOrientation, type GroupItem } from "../grouping";
import { renderRichText } from "../richTextRenderer";

const LINE = "border-border dark:border-border-dark";
const TAB =
  "flex-none cursor-pointer bg-transparent px-4 py-2.5 [font:inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary";

// The tab lists differ in the side of the line, so each orientation has its own classes.
const ORIENTATION = {
  horizontal: {
    list: `flex overflow-x-auto border-b ${LINE}`,
    tab: "border-0 border-b-2",
    panel: "py-[1em]",
  },
  vertical: {
    list: `flex flex-none flex-col border-r ${LINE}`,
    tab: "border-0 border-r-2 text-left",
    panel: "min-w-0 flex-1 py-[1em]",
  },
};

function TabsView({
  items,
  initial,
  vertical,
}: {
  items: GroupItem[];
  initial: number;
  vertical: boolean;
}) {
  const [active, setActive] = useState(initial);
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  // The items can shrink while a later tab is active.
  const current = active < items.length ? active : 0;

  function select(index: number) {
    setActive(index);
    tabs.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const last = items.length - 1;
    const previous = vertical ? "ArrowUp" : "ArrowLeft";
    const next = vertical ? "ArrowDown" : "ArrowRight";
    const target =
      event.key === next
        ? current === last ? 0 : current + 1
        : event.key === previous
          ? current === 0 ? last : current - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  }

  const classes = ORIENTATION[vertical ? "vertical" : "horizontal"];

  const content = (
    <>
      <div
        className={`np-core-tabs__list ${classes.list}`}
        role="tablist"
        aria-orientation={vertical ? "vertical" : "horizontal"}
        onKeyDown={onKeyDown}
      >
        {items.map((item, index) => (
          <button
            key={index}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${index}`}
            aria-selected={index === current}
            aria-controls={`${base}-panel-${index}`}
            tabIndex={index === current ? 0 : -1}
            className={`np-core-tabs__tab ${TAB} ${classes.tab} ${
              index === current
                ? "np-core-tabs__tab--active border-primary text-primary"
                : "border-transparent text-secondary"
            }`}
            onClick={() => setActive(index)}
          >
            {item.title}
          </button>
        ))}
      </div>
      {items.map((item, index) => (
        <div
          key={index}
          role="tabpanel"
          id={`${base}-panel-${index}`}
          aria-labelledby={`${base}-tab-${index}`}
          hidden={index !== current}
          className={`np-core-tabs__panel ${classes.panel}`}
        >
          {renderRichText(item.content)}
        </div>
      ))}
    </>
  );

  // The outer tag only exists to carry the modifier, so horizontal needs none.
  return vertical ? <div className="np-core-tabs--vertical flex gap-6">{content}</div> : content;
}

export default function TabsElement({
  settings = {},
}: {
  settings?: Record<string, unknown>;
  [prop: string]: unknown;
}) {
  const items = groupItems(settings.items);
  const initial = defaultTabIndex(settings.defaultTab, items.length);

  // A new default tab restarts the state, so the canvas follows the setting.
  return (
    <TabsView
      key={initial}
      items={items}
      initial={initial}
      vertical={tabsOrientation(settings.orientation) === "vertical"}
    />
  );
}
