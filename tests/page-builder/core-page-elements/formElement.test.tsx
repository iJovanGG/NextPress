import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import type { CanvasNode } from "NextPress/documents/tree";
import { pageCss } from "NextPress/page-builder/element-settings/pageCss";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { formStyleSettings } from "NextPress/page-builder/elements/form";
import type { FormField } from "NextPress/forms/shared/formTypes";
import { DEFAULT_FORM_OPTIONS } from "NextPress/forms/shared/formOptions";
import { loadOptions } from "NextPress/page-builder/registry/optionsLoader";
import { loadFormData } from "NextPress/page-builder/elements/formData";
import type { LoadDataContext } from "NextPress/page-builder/registry/dataLoader";
import { registerCorePageElements } from "../../helpers/testAddon";
import { elementRule } from "../../helpers/elementCss";

const store = vi.hoisted(() => ({
  forms: new Map<number, { id: number; title: string; submitLabel: string; fields: unknown[]; options: unknown }>(),
}));

vi.mock("NextPress/page-builder/registry/dataLoader", () => ({ loadInitialData: vi.fn(async () => null) }));
vi.mock("NextPress/forms/server/formCache", () => ({ loadForm: vi.fn(async (id: number) => store.forms.get(id)) }));
vi.mock("NextPress/cdn/cdnTags", () => ({ addCdnTag: vi.fn() }));
// Next turns this import into a reference. Here it would load the database client.
vi.mock("NextPress/forms/actions", () => ({ submitForm: vi.fn(), prepareForm: vi.fn() }));
vi.mock("NextPress/db/queries/forms", () => ({
  listFormTitles: vi.fn(async () => [...store.forms.values()].map(({ id, title }) => ({ id, title }))),
}));

beforeAll(registerCorePageElements);
beforeEach(() => store.forms.clear());

function storeForm(fields: FormField[], submitLabel = "Send") {
  store.forms.set(2, { id: 2, title: "Contact", submitLabel, fields, options: DEFAULT_FORM_OPTIONS });
}

async function html(settings: Record<string, unknown>) {
  const node: CanvasNode = { key: "form-1", elementId: coreElementId("form"), props: {}, settings, children: [] };
  return renderToStaticMarkup(<>{await new PageRenderer().renderPage([node])}</>);
}

const NAME_FIELD: FormField = {
  label: "Your name",
  description: [{ tag: "p", children: ["As on your ID."] }],
  widths: { xlarge: 50 },
  control: textControl({ name: "name", required: true, default: "Ana", placeholder: "Name" }),
};

test("the loader keeps the mail options on the server", async () => {
  store.forms.set(2, {
    id: 2,
    title: "Contact",
    submitLabel: "Send",
    fields: [],
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", sendConfirmation: true, confirmationField: "email" },
  });

  const data = await loadFormData({ settings: { form: "2" } } as unknown as LoadDataContext);

  expect(JSON.stringify(data)).not.toContain("office@example.com");
  expect(data).toMatchObject({ id: 2, options: { type: "contact", sendAgainLabel: "Send again" } });
});

describe("form element", () => {
  test("shows nothing without a form", async () => {
    storeForm([NAME_FIELD]);

    expect(await html({})).not.toContain("<form");
  });

  test("shows nothing for a deleted form", async () => {
    expect(await html({ form: "2" })).not.toContain("<form");
  });

  test("a field shows its label, required mark, input, default and description", async () => {
    storeForm([NAME_FIELD]);
    const markup = await html({ form: "2" });

    expect(markup).toContain("Your name");
    expect(markup).toContain(" *</span>");
    expect(markup).toMatch(/<input type="text"[^>]* placeholder="Name"[^>]* name="name" value="Ana"/);
    expect(markup).toContain("As on your ID.");
  });

  test("the label points at its input", async () => {
    storeForm([NAME_FIELD]);
    const markup = await html({ form: "2" });
    const labelFor = markup.match(/<label for="([^"]+)"/)?.[1];

    expect(labelFor).toBeTruthy();
    expect(markup).toMatch(new RegExp(`<input[^>]* id="${labelFor}"[^>]* name="name"`));
  });

  test("a hidden field is a hidden input only, with its default as JSON", async () => {
    storeForm([{ control: hiddenControl({ name: "source", default: "ad" }) }]);
    const markup = await html({ form: "2" });

    expect(markup).toMatch(/<input type="hidden" id="[^"]+" name="source" value="&quot;ad&quot;"\/>/);
    expect(markup).not.toContain("<label");
  });

  test("the fields sit in the 10-column grid of a container, with their widths", async () => {
    storeForm([NAME_FIELD]);
    const markup = await html({ form: "2" });

    expect(markup).toContain("np-core-form__fields");
    expect(markup).toContain("col-span-5");
  });

  test("the submit button shows the submit label of the form", async () => {
    storeForm([NAME_FIELD], "Send message");

    expect(await html({ form: "2" })).toMatch(/<button type="submit"[^>]*>Send message<\/button>/);
  });

  test("the submit button takes the variant, the size and full width of the Button element", async () => {
    storeForm([NAME_FIELD]);
    const markup = await html({ form: "2", variant: "outline", size: "lg", fullWidth: true });

    expect(markup).toMatch(/<button type="submit" class="[^"]*np-core-button--outline[^"]*np-core-button--lg[^"]*np-core-button--full/);
  });

  test.each([
    [undefined, "justify-start"],
    ["center", "justify-center"],
    ["end", "justify-end"],
  ])("alignment %s puts the button row at %s", async (alignment, justify) => {
    storeForm([NAME_FIELD]);
    const markup = await html({ form: "2", buttonAlignment: alignment });

    expect(markup).toMatch(new RegExp(`class="np-core-form__actions [^"]*${justify}`));
  });

  test("the gap settings write their variables into the page CSS", () => {
    const key = "core:form-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
    const node: CanvasNode = { key, elementId: coreElementId("form"), props: {}, settings: {}, children: [] };
    const desktop = {
      [key]: {
        columnGap: { value: { default: { size: 20, unit: "px" } } },
        rowGap: { value: { default: { size: 2, unit: "rem" } } },
      },
    };

    const styled = { ...node, fields: styleFields(formStyleSettings) };

    const css = pageCss({ viewports: { desktop }, nodes: {} }, [styled]);

    expect(css).toContain("--np-form-column-gap: 20px");
    expect(css).toContain("--np-form-row-gap: 2rem");
  });

  test("the gaps read their variables, 0.75rem without a value, and the row gap spaces the button", () => {
    expect(elementRule(".np-core-form__fields")).toContain("column-gap: var(--np-form-column-gap, 0.75rem)");
    expect(elementRule(".np-core-form__fields")).toContain("row-gap: var(--np-form-row-gap, 0.75rem)");
    expect(elementRule(".np-core-form__actions")).toContain("margin-top: var(--np-form-row-gap, 0.75rem)");
  });

  test("the form select lists the stored forms by title", async () => {
    storeForm([]);

    expect(await loadOptions("core:formTitles")).toEqual([{ value: "2", label: "Contact" }]);
  });
});
