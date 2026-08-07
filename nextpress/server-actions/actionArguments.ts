import { parse, stringify } from "devalue";

// The multipart body of an action call: the devalue-encoded argument list in one field,
// each FormData's entries as parts named "<placeholder>:<key>".
const ARGUMENTS_FIELD = "args";
const FORM_PART = /^(\d+):([\s\S]*)$/;

export function encodeActionArguments(args: unknown[]): FormData {
  const forms: FormData[] = [];
  const placeholderOf = (form: FormData): string => {
    forms.push(form);
    return String(forms.length - 1);
  };

  const reduceFormData = (value: unknown): string | false => value instanceof FormData && placeholderOf(value);

  const body = new FormData();
  body.append(ARGUMENTS_FIELD, stringify(args, { FormData: reduceFormData }));

  forms.forEach((form, placeholder) => {
    for (const [key, value] of form) body.append(`${placeholder}:${key}`, value);
  });
  return body;
}

export function decodeActionArguments(body: FormData): unknown[] {
  const forms = new Map<string, FormData>();
  const formAt = (placeholder: string): FormData => {
    if (!forms.has(placeholder)) forms.set(placeholder, new FormData());
    return forms.get(placeholder)!;
  };

  for (const [name, value] of body) {
    const part = FORM_PART.exec(name);
    if (part) formAt(part[1]).append(part[2], value);
  }

  return parse(String(body.get(ARGUMENTS_FIELD) ?? "[]"), { FormData: formAt });
}
