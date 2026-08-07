import { validLink } from "../container";
import { buttonClassName } from "./buttonClasses";

export default function ButtonElement({ settings = {} }: { settings?: Record<string, unknown>; [prop: string]: unknown }) {
  const href = validLink(settings.link);
  const rel = [settings.newTab === true && "noopener", settings.nofollow === true && "nofollow"]
    .filter(Boolean)
    .join(" ");

  return (
    <a
      className={buttonClassName(settings)}
      href={href}
      target={href && settings.newTab === true ? "_blank" : undefined}
      rel={href && rel ? rel : undefined}
    >
      {String(settings.text ?? "Click here")}
    </a>
  );
}
