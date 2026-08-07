import { describe, expect, test } from "vitest";
import { FORM_CATALOG, catalogEntry } from "NextPress/forms/client/formCatalog";
import {
  changeControl,
  changeField,
  changeLabel,
  changeOptions,
  createField,
  duplicateField,
  insertField,
  moveField,
  removeField,
  markSaved,
  toEditedFields,
  toFormFields,
  type EditedField,
} from "NextPress/forms/client/fieldOperations";

function field(key: string, name: string, label = name): EditedField {
  return { isNew: false, key, label, sendInSubmit: true, control: { type: "text", name } };
}

const names = (fields: EditedField[]) => fields.map((entry) => entry.control.name);
const keys = (fields: EditedField[]) => fields.map((entry) => entry.key);

describe("placing a field from the catalog", () => {
  test("each preset places a text field with its input type", () => {
    const placed = FORM_CATALOG.filter((entry) => entry.start.control.type === "text").map((entry) =>
      createField([], entry)
    );

    expect(placed.map((entry) => [entry.control.type, entry.control.type === "text" && entry.control.inputType])).toEqual([
      ["text", "text"],
      ["text", "email"],
      ["text", "tel"],
      ["text", "url"],
    ]);
  });

  test("a new field takes the entry label, a name from it, and the defaults", () => {
    const created = createField([], catalogEntry("email")!);

    expect(created).toMatchObject({ label: "Email", sendInSubmit: true, control: { name: "email" } });
  });

  test("a name that is taken gets a number", () => {
    const entry = catalogEntry("email")!;
    const first = createField([], entry);
    const second = createField([first], entry);
    const third = createField([first, second], entry);

    expect(names([first, second, third])).toEqual(["email", "email_2", "email_3"]);
  });

  test("a field goes in at the slot", () => {
    const list = [field("a", "a"), field("b", "b")];

    expect(keys(insertField(list, field("c", "c"), 1))).toEqual(["a", "c", "b"]);
    expect(keys(insertField(list, field("c", "c"), 2))).toEqual(["a", "b", "c"]);
    expect(keys(insertField(list, field("c", "c"), 0))).toEqual(["c", "a", "b"]);
  });
});

// A field that the builder has not saved yet.
function unsaved(key: string, name: string, label = name): EditedField {
  return { ...field(key, name, label), isNew: true };
}

describe("the label and the name", () => {
  test("the name follows the label", () => {
    const list = [unsaved("a", "your_email", "Your email")];

    const changed = changeLabel(list, "a", "Work email");

    expect(changed[0]).toMatchObject({ label: "Work email", control: { name: "work_email" } });
  });

  test("the name that follows gets a number when another field has it", () => {
    const list = [unsaved("a", "mail", "Mail"), unsaved("b", "other", "Other")];

    const changed = changeLabel(list, "b", "Mail");

    expect(changed[1].control.name).toBe("mail_2");
  });

  test("an edit of the name stops the name from following the label", () => {
    const list = [unsaved("a", "your_email", "Your email")];

    const renamed = changeControl(list, "a", { name: "contact" });
    const relabeled = changeLabel(renamed, "a", "Work email");

    expect(relabeled[0]).toMatchObject({ label: "Work email", control: { name: "contact" } });
  });

  test("a field whose name never matched its label keeps its name", () => {
    const list = [unsaved("a", "custom", "Your email")];

    expect(changeLabel(list, "a", "Other")[0].control.name).toBe("custom");
  });

  test("a field that was saved keeps its name when the label changes", () => {
    const list = [field("a", "your_email", "Your email")];

    const changed = changeLabel(list, "a", "Work email");

    expect(changed[0]).toMatchObject({ label: "Work email", control: { name: "your_email" } });
  });

  test("a field placed from the catalog is new, and a save makes it saved", () => {
    const placed = createField([], catalogEntry("email")!);

    expect(placed.isNew).toBe(true);
    expect(markSaved([placed], new Set([placed.key]))[0].isNew).toBe(false);
    expect(markSaved([placed], new Set())[0].isNew).toBe(true);
  });
});

describe("duplicate", () => {
  test("the copy sits after the original with a new key and a new name", () => {
    const list = [field("a", "email"), field("b", "phone")];

    const copied = duplicateField(list, "a");

    expect(names(copied)).toEqual(["email", "email_2", "phone"]);
    expect(new Set(keys(copied)).size).toBe(3);
  });

  test("the copy keeps the settings of the original", () => {
    const original: EditedField = { ...field("a", "email"), control: { type: "text", name: "email", required: true, placeholder: "x" } };

    const copy = duplicateField([original], "a")[1];

    expect(copy).toMatchObject({ control: { required: true, placeholder: "x" }, label: "email" });
  });

  test("a second copy gets the next number", () => {
    const once = duplicateField([field("a", "email")], "a");

    expect(names(duplicateField(once, "a"))).toEqual(["email", "email_3", "email_2"]);
  });

  test("a copy of a numbered name counts on from the name without its number", () => {
    const once = duplicateField([field("a", "email")], "a");

    expect(names(duplicateField(once, once[1].key))).toEqual(["email", "email_2", "email_3"]);
  });
});

describe("change the position", () => {
  const list = [field("a", "a"), field("b", "b"), field("c", "c")];

  test("a field moves later", () => {
    expect(keys(moveField(list, "a", 2))).toEqual(["b", "a", "c"]);
    expect(keys(moveField(list, "a", 3))).toEqual(["b", "c", "a"]);
  });

  test("a field moves earlier", () => {
    expect(keys(moveField(list, "c", 0))).toEqual(["c", "a", "b"]);
    expect(keys(moveField(list, "c", 1))).toEqual(["a", "c", "b"]);
  });

  test("a move to the slot beside the field changes nothing", () => {
    expect(keys(moveField(list, "b", 1))).toEqual(["a", "b", "c"]);
    expect(keys(moveField(list, "b", 2))).toEqual(["a", "b", "c"]);
  });

  test("an unknown key changes nothing", () => {
    expect(keys(moveField(list, "z", 0))).toEqual(["a", "b", "c"]);
  });
});

describe("delete", () => {
  test("removes only that field", () => {
    const list = [field("a", "a"), field("b", "b")];

    expect(keys(removeField(list, "a"))).toEqual(["b"]);
  });
});

describe("the options of a field", () => {
  const red = { label: "Red", value: "red" };
  const blue = { label: "Blue", value: "blue" };
  const base = { ...field("a", "color"), control: { type: "select" as const, name: "color", options: [red, blue] } };
  const withDefault = (value: string | string[]): EditedField => ({ ...base, control: { ...base.control, default: value } });

  test("each option entry in the catalog starts with options", () => {
    const entries = FORM_CATALOG.filter((entry) => ["select", "radio", "toggles"].includes(entry.start.control.type));

    expect(entries).toHaveLength(4);
    for (const entry of entries) {
      const { control } = createField([], entry);
      expect("options" in control && control.options.length).toBeGreaterThan(0);
    }
  });

  test("a checkbox entry places a checkbox with no options", () => {
    const placed = createField([], catalogEntry("checkbox")!);

    expect(placed).toMatchObject({ control: { type: "boolean", name: "checkbox" } });
    expect("options" in placed.control).toBe(false);
  });

  test("a default that is still an option stays", () => {
    const changed = changeOptions([withDefault("red")], "a", [red]);

    expect(changed[0].control.default).toBe("red");
  });

  test("a default that is no longer an option goes", () => {
    const changed = changeOptions([withDefault("blue")], "a", [red]);

    expect(changed[0].control.default).toBeUndefined();
  });

  test("a list default keeps the values that are still options", () => {
    const changed = changeOptions([withDefault(["red", "blue"])], "a", [blue]);

    expect(changed[0].control.default).toEqual(["blue"]);
    expect(changeOptions(changed, "a", [red])[0].control.default).toBeUndefined();
  });
});

describe("the remaining catalog entries", () => {
  test("each entry places the control type it names, with a name from its label", () => {
    const placed = FORM_CATALOG.map((entry) => createField([], entry));

    expect(placed.map((entry) => entry.control.type)).toEqual([
      "text", "text", "text", "text", "textarea", "number", "boolean",
      "select", "select", "radio", "toggles", "date", "datetime", "time", "fileupload", "hidden",
    ]);
    expect(new Set(names(placed)).size).toBe(placed.length);
  });

  test("the date and time entry places a datetime field with no min and no max", () => {
    const placed = createField([], catalogEntry("datetime")!);

    expect(placed.control).toEqual({ type: "datetime", name: "date_and_time" });
  });

  test("a hidden field has no label and no send in submit", () => {
    const hidden = createField([], catalogEntry("hidden")!);

    expect(hidden).toEqual({ key: hidden.key, isNew: true, control: { type: "hidden", name: "hidden" } });
  });

  test("a second hidden field gets a numbered name", () => {
    const first = createField([], catalogEntry("hidden")!);

    expect(createField([first], catalogEntry("hidden")!).control.name).toBe("hidden_2");
  });

  test("a duplicate of a hidden field keeps it hidden with a new name", () => {
    const hidden = createField([], catalogEntry("hidden")!);

    const copy = duplicateField([hidden], hidden.key)[1];

    expect(copy).toMatchObject({ control: { type: "hidden", name: "hidden_2" } });
    expect(copy.label).toBeUndefined();
  });
});

describe("the control of a field", () => {
  test("a change keeps the type and the other properties", () => {
    const list: EditedField[] = [{ ...field("a", "a"), control: { type: "text", name: "a", placeholder: "x" } }];

    const changed = changeControl(list, "a", { inputType: "email" });

    expect(changed[0].control).toEqual({ type: "text", name: "a", placeholder: "x", inputType: "email" });
  });

  test("the multi-select entry is a select with several values", () => {
    expect(createField([], catalogEntry("multiselect")!).control).toMatchObject({ type: "select", multiple: true });
  });
});

describe("duplicate with an HTML id", () => {
  test("the copy has no HTML id, so the ids of the form stay unique", () => {
    const original: EditedField = { ...field("a", "email"), control: { type: "text", name: "email", id: "mail-input" } };

    const copy = duplicateField([original], "a")[1];

    expect(copy.control.id).toBeUndefined();
    expect(duplicateField([original], "a")[0].control.id).toBe("mail-input");
  });
});

describe("the keys of the builder", () => {
  test("a loaded form gets the same different key for each field every time, and a save takes the keys away", () => {
    const stored = [field("x", "a"), field("x", "b")].map(({ key: _key, isNew: _isNew, ...rest }) => rest);

    const edited = toEditedFields(stored);

    expect(keys(edited)).toEqual(keys(toEditedFields(stored)));
    expect(new Set(keys(edited)).size).toBe(2);
    expect(edited.every((entry) => !entry.isNew)).toBe(true);
    expect(toFormFields(edited)).toEqual(stored);
  });
});
