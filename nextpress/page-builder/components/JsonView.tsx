import type { ReactNode } from "react";

const STRING_COLOR = "text-success-600 dark:text-success-500";
const NUMBER_COLOR = "text-brand-600 dark:text-brand-400";
const BOOLEAN_COLOR = "text-warning-600 dark:text-warning-500";
const NULL_COLOR = "text-gray-500 dark:text-gray-400";

function colored(color: string, text: string): ReactNode {
  return <span className={color}>{text}</span>;
}

function jsonNodes(value: unknown, indent: string): ReactNode {
  if (value === null || value === undefined) return colored(NULL_COLOR, "null");
  if (typeof value === "string") return colored(STRING_COLOR, JSON.stringify(value));
  if (typeof value === "number") return colored(NUMBER_COLOR, String(value));
  if (typeof value === "boolean") return colored(BOOLEAN_COLOR, String(value));

  const inner = `${indent}  `;

  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return (
      <>
        {"[\n"}
        {value.map((item, index) => (
          <span key={index}>
            {inner}
            {jsonNodes(item, inner)}
            {index < value.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {`${indent}]`}
      </>
    );
  }

  const entries = Object.entries(value as object).filter(([, item]) => item !== undefined);
  if (entries.length === 0) return "{}";

  return (
    <>
      {"{\n"}
      {entries.map(([key, item], index) => (
        <span key={key}>
          {inner}
          {JSON.stringify(key)}
          {": "}
          {jsonNodes(item, inner)}
          {index < entries.length - 1 ? ",\n" : "\n"}
        </span>
      ))}
      {`${indent}}`}
    </>
  );
}

export default function JsonView({ value }: { value: unknown }) {
  return jsonNodes(value, "");
}
