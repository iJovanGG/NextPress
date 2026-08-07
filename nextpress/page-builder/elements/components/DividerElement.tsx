import { createElement } from "react";
import { DIVIDER_TEXT_TAGS, POSITIONS, oneOf } from "../basic";

const BOX = "np-core-divider__box flex py-2.5";

export default function DividerElement({ settings = {} }: { settings?: Record<string, unknown>; [prop: string]: unknown }) {
  const text = String(settings.text ?? "");

  if (!text) {
    return (
      <div className={BOX}>
        <hr className="np-core-divider__line m-0 border-0" />
      </div>
    );
  }

  const position = oneOf(POSITIONS, settings.textPosition, "center");
  const line = "np-core-divider__line flex-1";

  return (
    <div className={BOX}>
      <div
        role="separator"
        className={`np-core-divider--text np-core-divider--text-${position} flex items-center`}
      >
        <span className={`${line} ${position === "start" ? "hidden" : ""}`} />
        {createElement(oneOf(DIVIDER_TEXT_TAGS, settings.textTag, "span"), { className: "np-core-divider__text m-0" }, text)}
        <span className={`${line} ${position === "end" ? "hidden" : ""}`} />
      </div>
    </div>
  );
}
