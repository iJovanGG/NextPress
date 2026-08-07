import type { ContentField } from "NextPress/page-builder/element-settings/settingsTypes";

// The languages the Code element can color. The highlighter registers the same names.
export const CODE_LANGUAGES = [
  { value: "plaintext", label: "Plain text" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "json", label: "JSON" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "sql", label: "SQL" },
  { value: "bash", label: "Bash" },
  { value: "php", label: "PHP" },
  { value: "python", label: "Python" },
  { value: "java", label: "Java" },
  { value: "c", label: "C" },
  { value: "cpp", label: "C++" },
  { value: "csharp", label: "C#" },
  { value: "go", label: "Go" },
  { value: "rust", label: "Rust" },
  { value: "ruby", label: "Ruby" },
  { value: "yaml", label: "YAML" },
  { value: "markdown", label: "Markdown" },
  { value: "diff", label: "Diff" },
] as const;

export const codeSettings: ContentField[] = [
  { key: "code", type: "textarea", label: "Code", rows: 12, maxLength: 50000 },
  { key: "language", type: "select", label: "Language", default: "plaintext", options: [...CODE_LANGUAGES] },
  { key: "lineNumbers", type: "boolean", label: "Line Numbers", default: true },
  {
    key: "startLine",
    type: "number",
    label: "First Line Number",
    default: 1,
    min: 1,
    max: 100000,
    step: 1,
    condition: { terms: [{ name: "lineNumbers", value: true }] },
  },
];
