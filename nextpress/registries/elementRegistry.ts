import type { AddonPageElement } from "NextPress/registries/types/elements";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import { elementId } from "NextPress/addon-runtime/elementIds";
import { iconError } from "NextPress/icons/iconValue";
import type { ContentField, ElementSettingField, SettingCondition, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import { repeaterProblem, TYPOGRAPHY_PARTS } from "NextPress/page-builder/element-settings/settingsTypes";
import { hostStyleSettings, isHostKey, styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import type { ClientComponentRegistry } from "NextPress/registries/clientComponentRegistry";

// Element declarations from active addons. Holds declarations rather than
// configs, since each PageManager builds its own.
//
// Keyed by the prefixed id ("blog:commentlist"), the same key the browser
// registry uses, so a lookup is a get rather than a scan and two addons may
// each ship an element of the same name.

export interface RegisteredRequiredStylesheet {
  url: string;
  // "" for an outside URL.
  hash: string;
}

export interface RegisteredElement extends Omit<AddonPageElement, "styleSettings" | "requiredStylesheets"> {
  // With the flags that the host sets on a style field.
  styleSettings?: ElementSettingField[];
  // Valid entries only, each URL once.
  requiredStylesheets?: RegisteredRequiredStylesheet[];
  // The full id, "blog:commentlist".
  id: string;
  // The addon key that registered it.
  owner: string;
}

// The name is written into the CSS text, so it must not end the rule.
const CSS_VARIABLE = /^--[a-z][a-z0-9-]*$/;

// The target is written into the selector of a rule, so it must not end the rule:
// names of tags, classes and ids, joined by a space or a `>`.
const NAME = String.raw`[.#][A-Za-z_][\w-]*`;
const COMPOUND = String.raw`(?:[A-Za-z][A-Za-z0-9]*(?:${NAME})*|(?:${NAME})+)`;
const CSS_TARGET = new RegExp(String.raw`^${COMPOUND}(?:(?: +| *> *)${COMPOUND})*$`);

// The property is written into a declaration, so it must not end the rule. A
// custom property goes through cssVariable.
const CSS_PROPERTY = /^-?[a-z]+(-[a-z]+)*$/;

const CONTENT_REFUSED = [
  "cssVariable",
  "hoverCssVariable",
  "cssTarget",
  "cssProperty",
  "supportsDarkmode",
  "tab",
] as const;

const STYLE_TYPES: string[] = [
  "select",
  "number",
  "length",
  "color",
  "dimensions",
  "boxshadow",
  "textshadow",
  "gradient",
  "filter",
  "transform",
  "transition",
  "typography",
];

const HOST_STYLE_KEYS = new Set(hostStyleSettings.map((field) => field.key));

// The keys that the condition and its groups name.
function conditionKeys(condition: SettingCondition): string[] {
  return condition.terms.flatMap((term) => ("terms" in term ? conditionKeys(term) : [term.name]));
}

// The variable names of a field, normal and hover.
function variablesOf(field: ElementSettingField): string[] {
  return [field.cssVariable, field.hoverCssVariable].flatMap((variable) =>
    typeof variable === "string" ? [variable] : variable ? Object.values(variable) : []
  );
}

// A variable name for every typography part, and nothing else.
function isFullObject(variable: unknown): boolean {
  return (
    typeof variable === "object" &&
    variable !== null &&
    Object.keys(variable).length === TYPOGRAPHY_PARTS.length &&
    TYPOGRAPHY_PARTS.every((part) => typeof (variable as Record<string, unknown>)[part] === "string")
  );
}

interface Context {
  styleKeys: Set<string>;
  // The key of an earlier field of the element is this field's key.
  duplicateKey: boolean;
  // A variable name of this field that an earlier field, or this one, already uses.
  repeatedVariable?: string;
}

// The problems both kinds of field share.
function sharedProblem(field: ElementSettingField, context: Context): string | undefined {
  if (isHostKey(field.key)) return `the key "${field.key}" belongs to a host field`;
  if (context.duplicateKey) return `another setting already uses the key "${field.key}"`;
  if (!field.condition) return undefined;
  const styleKey = conditionKeys(field.condition).find(
    (key) => context.styleKeys.has(key) || HOST_STYLE_KEYS.has(key)
  );
  return styleKey ? `the condition names "${styleKey}", which has a value for each viewport` : undefined;
}

// Why the content field is refused, or undefined.
function contentProblem(field: ElementSettingField, context: Context): string | undefined {
  const refused = CONTENT_REFUSED.find((property) => (field as unknown as Record<string, unknown>)[property] !== undefined);
  if (refused) return `a content field cannot have ${refused}`;
  if (field.type === "repeater") {
    const problem = repeaterProblem(field);
    if (problem) return problem;
  }
  return sharedProblem(field, context);
}

// Why the variable form of a style field is refused, or undefined.
function variableProblem(field: ElementSettingField): string | undefined {
  const typography = field.type === "typography";
  if (typography ? !isFullObject(field.cssVariable) : typeof field.cssVariable !== "string") {
    return typography
      ? "a typography field needs a variable name for every part"
      : "only a typography field can have an object as its cssVariable";
  }
  if (field.hoverCssVariable !== undefined && (typography ? !isFullObject(field.hoverCssVariable) : typeof field.hoverCssVariable !== "string")) {
    return "hoverCssVariable has a different shape from cssVariable";
  }
  if (field.cssProperty !== undefined) return "a cssVariable field cannot have a cssProperty";
  const invalid = variablesOf(field).find((name) => !CSS_VARIABLE.test(name));
  if (invalid !== undefined) return `the variable "${invalid}" must match ${CSS_VARIABLE.source}`;
  return undefined;
}

// Why the target form of a style field is refused, or undefined.
function targetProblem(field: ElementSettingField): string | undefined {
  if (typeof field.cssTarget !== "string" || !CSS_TARGET.test(field.cssTarget)) {
    return 'the cssTarget must be tag names, classes and ids, separated by a space or ">"';
  }
  if (field.hoverCssVariable !== undefined) return "a cssTarget field cannot have a hoverCssVariable; use hasHover";
  // Typography writes its own properties; any other type writes the one property.
  return field.type === "typography" ? typographyTargetProblem(field) : propertyTargetProblem(field);
}

function typographyTargetProblem(field: ElementSettingField): string | undefined {
  return field.cssProperty === undefined ? undefined : "a typography field cannot have a cssProperty";
}

function propertyTargetProblem(field: ElementSettingField): string | undefined {
  if (field.cssProperty === undefined) return "a cssTarget field needs a cssProperty";
  if (typeof field.cssProperty !== "string" || !CSS_PROPERTY.test(field.cssProperty)) {
    return `the cssProperty must match ${CSS_PROPERTY.source}`;
  }
  return undefined;
}

// Why the style field is refused, or undefined.
function styleProblem(field: ElementSettingField, context: Context): string | undefined {
  if (!STYLE_TYPES.includes(field.type)) return `a style field cannot be type "${field.type}"`;
  if (field.cssVariable !== undefined && field.cssTarget !== undefined) {
    return "a style field needs a cssVariable or a cssTarget, not both";
  }
  if (field.cssVariable === undefined && field.cssTarget === undefined) {
    return "a style field needs a cssVariable or a cssTarget";
  }
  if ("default" in field && field.default !== undefined) {
    return "a style field cannot have a default; set it in the element stylesheet";
  }
  const problem = field.cssTarget === undefined ? variableProblem(field) : targetProblem(field);
  if (problem) return problem;
  // The CSS checks a select value against inline options only.
  if (field.type === "select" && typeof field.options === "string") {
    return "a select style field needs inline options, not a loader";
  }
  if (context.repeatedVariable) return `the variable "${context.repeatedVariable}" is used two times in this element`;
  return sharedProblem(field, context);
}

// The fields without a refused one. Each refused field is logged.
function checkedFields(
  id: string,
  content: ContentField[],
  style: StyleField[]
): { settings: ContentField[]; styleSettings: ElementSettingField[] } {
  const styleKeys = new Set(style.map((field) => field.key));
  const seenKeys = new Set<string>();
  const seenVariables = new Set<string>();
  const kept = <F extends ElementSettingField>(fields: F[], problemOf: typeof contentProblem) =>
    fields.filter((field) => {
      const names = variablesOf(field);
      const context: Context = {
        styleKeys,
        duplicateKey: seenKeys.has(field.key),
        repeatedVariable: names.find((name, index) => seenVariables.has(name) || names.indexOf(name) !== index),
      };
      seenKeys.add(field.key);
      const problem = problemOf(field, context);
      if (!problem) for (const name of names) seenVariables.add(name);
      if (problem) console.warn(`[nextpress] element "${id}" setting "${field.key}": ${problem} -- setting dropped`);
      return !problem;
    });
  return { settings: kept(content, contentProblem), styleSettings: styleFields(kept(style, styleProblem)) };
}

function checkedRequiredStylesheets(id: string, declared: unknown[]): RegisteredRequiredStylesheet[] {
  const byUrl = new Map<string, RegisteredRequiredStylesheet>();
  for (const entry of declared) {
    const { url, hash } = (entry ?? {}) as { url?: unknown; hash?: unknown };
    if (typeof url !== "string") {
      console.warn(`[nextpress] element "${id}" required stylesheet ${JSON.stringify(entry)}: no url -- entry dropped`);
      continue;
    }
    if (!byUrl.has(url)) byUrl.set(url, { url, hash: typeof hash === "string" ? hash : "" });
  }
  return [...byUrl.values()];
}

export class ElementRegistry implements AddonRegistry {
  private elements = new AddonKeyedMap<RegisteredElement>();

  // A getter: the two registries each need the other.
  constructor(private readonly clientComponents: () => ClientComponentRegistry) {}

  // Elements and client components share one id namespace, so each id is
  // checked against both.
  findConflicts(addon: ActivatedAddon): string[] {
    const conflicts: string[] = [];
    for (const element of addon.manifest.pageElements ?? []) {
      const id = elementId(addon.name, element.name);
      const owner = this.owner(id) ?? this.clientComponents().owner(id);
      if (owner && owner !== addon.key) {
        conflicts.push(`element "${element.name}" is already registered by "${owner}"`);
      }
    }
    return conflicts;
  }

  register(addon: ActivatedAddon): void {
    for (const element of addon.manifest.pageElements ?? []) {
      const id = elementId(addon.name, element.name);
      const iconProblem = element.icon === undefined ? undefined : iconError(element.icon);
      if (iconProblem) {
        console.warn(`[nextpress] element "${id}" icon: ${iconProblem} -- icon dropped`);
      }

      const checked = checkedFields(id, element.settings ?? [], element.styleSettings ?? []);
      const { requiredStylesheets, ...declared } = element;
      const required = Array.isArray(requiredStylesheets)
        ? { requiredStylesheets: checkedRequiredStylesheets(id, requiredStylesheets) }
        : {};
      this.elements.set(addon.key, id, {
        ...declared,
        ...required,
        ...(element.settings && { settings: checked.settings }),
        ...(element.styleSettings && { styleSettings: checked.styleSettings }),
        ...(iconProblem ? { icon: undefined } : {}),
        id,
        owner: addon.key,
      });
    }
  }

  unregisterAddon(addonKey: string): void {
    this.elements.deleteAddon(addonKey);
  }

  values(): RegisteredElement[] {
    return this.elements.values();
  }

  // The required stylesheets of every element, each URL once, in registration order.
  requiredStylesheets(): RegisteredRequiredStylesheet[] {
    const byUrl = new Map<string, RegisteredRequiredStylesheet>();
    for (const element of this.elements.values()) {
      for (const required of element.requiredStylesheets ?? []) {
        if (!byUrl.has(required.url)) byUrl.set(required.url, required);
      }
    }
    return [...byUrl.values()];
  }

  // Takes the prefixed id ("blog:commentlist"), as the key is stored.
  get(id: string): RegisteredElement | undefined {
    return this.elements.get(id);
  }

  owner(id: string): string | undefined {
    return this.elements.get(id)?.owner;
  }
}
