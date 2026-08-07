// No "use client": the validator and the renderers use it on the server.

export type AttributeMap = Record<string, string | true>;

export interface ParsedAttributes {
  attributes: AttributeMap;
  // One message for each line that is left out.
  problems: string[];
}

const MAX_ATTRIBUTES = 20;
const ATTRIBUTE_NAME = /^[a-z_][a-z0-9_-]*$/;
// React leaves these out when the value is an empty string.
const BOOLEAN_ATTRIBUTES = new Set(["hidden", "inert", "itemscope", "autofocus"]);

// Why a name is refused. Event handlers (on...) run script, React takes style
// as an object, the builder sets data-element-id and data-selected on every
// element, and the rest are React props.
const REFUSED: Record<string, string> = {
  id: "use the CSS ID field for id",
  class: "use the CSS Classes field for class",
  style: "use Custom CSS for style",
  "data-element-id": "data-element-id is reserved",
  "data-selected": "data-selected is reserved",
  children: "children is reserved",
  key: "key is reserved",
  ref: "ref is reserved",
};

function refusal(name: string): string | undefined {
  if (!ATTRIBUTE_NAME.test(name)) return `${name} is not a valid attribute name`;
  if (name.startsWith("on")) return "event attributes (on...) are not allowed";
  return REFUSED[name];
}

// One `name|value` per line; names are made lowercase. A line with no value
// gives an empty value, or a present boolean attribute. Blank lines are skipped.
export function parseAttributes(text: string): ParsedAttributes {
  const attributes: AttributeMap = {};
  const problems: string[] = [];

  text.split("\n").forEach((line, index) => {
    const bar = line.indexOf("|");
    const name = (bar < 0 ? line : line.slice(0, bar)).trim().toLowerCase();
    if (name === "") return;

    const problem = refusal(name);
    if (problem) {
      problems.push(`Line ${index + 1}: ${problem}`);
      return;
    }
    if (Object.keys(attributes).length >= MAX_ATTRIBUTES) {
      problems.push(`Line ${index + 1}: at most ${MAX_ATTRIBUTES} attributes`);
      return;
    }

    const value = bar < 0 ? "" : line.slice(bar + 1).trim();
    attributes[name] = value === "" && BOOLEAN_ATTRIBUTES.has(name) ? true : value;
  });

  return { attributes, problems };
}
