// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { SubmitAction } from "NextPress/forms/client/NextpressForm";
import { attributesControl } from "NextPress/components/input-controls/factory/attributesControl";
import { boxshadowControl } from "NextPress/components/input-controls/factory/boxshadowControl";
import { colorControl } from "NextPress/components/input-controls/factory/colorControl";
import { cssControl } from "NextPress/components/input-controls/factory/cssControl";
import { dimensionsControl } from "NextPress/components/input-controls/factory/dimensionsControl";
import { filepickerControl } from "NextPress/components/input-controls/factory/filepickerControl";
import { filterControl } from "NextPress/components/input-controls/factory/filterControl";
import { galleryControl } from "NextPress/components/input-controls/factory/galleryControl";
import { gradientControl } from "NextPress/components/input-controls/factory/gradientControl";
import { htmlControl } from "NextPress/components/input-controls/factory/htmlControl";
import { iconControl } from "NextPress/components/input-controls/factory/iconControl";
import { lengthControl } from "NextPress/components/input-controls/factory/lengthControl";
import { multiselectControl } from "NextPress/components/input-controls/factory/multiselectControl";
import { numberControl } from "NextPress/components/input-controls/factory/numberControl";
import { repeaterControl } from "NextPress/components/input-controls/factory/repeaterControl";
import { richtextControl } from "NextPress/components/input-controls/factory/richtextControl";
import { searchselectControl } from "NextPress/components/input-controls/factory/searchselectControl";
import { svgControl } from "NextPress/components/input-controls/factory/svgControl";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { textshadowControl } from "NextPress/components/input-controls/factory/textshadowControl";
import { transformControl } from "NextPress/components/input-controls/factory/transformControl";
import { transitionControl } from "NextPress/components/input-controls/factory/transitionControl";
import { typographyControl } from "NextPress/components/input-controls/factory/typographyControl";
import { validateFields } from "NextPress/forms/shared/formChecks";
import type { FormField } from "NextPress/forms/shared/formTypes";

// The server actions of the host reach the database, so the pickers get stand-ins.
vi.mock("NextPress/media/actions", () => ({ fetchMedia: vi.fn(), requestUpload: vi.fn(), pickMedia: vi.fn(), pickManyMedia: vi.fn() }));
vi.mock("NextPress/theme-variables/pickerColorsAction", () => ({ getPickerColors: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const REQUIRED = "This field is required.";
const NO_LOAD = async () => ({ options: [], hasMore: false });

test("a text value control checks its text rules", () => {
  expect(colorControl({ name: "c", required: true }).validate("")).toBe(REQUIRED);
  expect(colorControl({ name: "c" }).validate(5)).toBe("Must be text.");
  expect(colorControl({ name: "c" }).emptyValue()).toBe("");

  expect(attributesControl({ name: "a" }).validate("onclick|run()")).toBeTypeOf("string");
  expect(attributesControl({ name: "a" }).validate("data-x|1")).toBeUndefined();
  expect(htmlControl({ name: "h", maxLength: 3 }).validate("<p>")).toBeUndefined();
  expect(htmlControl({ name: "h", maxLength: 3 }).validate("<p>x")).toBe("Must be at most 3 characters");
  expect(svgControl({ name: "s" }).validate("<div></div>")).toBe("Must be one <svg> element");
  expect(svgControl({ name: "s" }).validate("<svg></svg>")).toBeUndefined();
  expect(cssControl({ name: "c" }).validate("</style><p>")).toBe("CSS must not contain </style");
  expect(cssControl({ name: "c" }).validate("p { color: red }")).toBeUndefined();
});

test("an object value control refuses text and a list, and an empty one is null", () => {
  const objectControls = [
    gradientControl({ name: "a" }),
    boxshadowControl({ name: "a" }),
    transformControl({ name: "a" }),
    filterControl({ name: "a" }),
    transitionControl({ name: "a" }),
    textshadowControl({ name: "a" }),
    typographyControl({ name: "a" }),
    dimensionsControl({ name: "a" }),
    filepickerControl({ name: "a" }),
  ];

  for (const control of objectControls) {
    expect(control.validate("text")).toBeTypeOf("string");
    expect(control.validate([1])).toBeTypeOf("string");
    expect(control.emptyValue()).toBeNull();
  }
  expect(gradientControl({ name: "a" }).validate({ from: "#fff" })).toBeUndefined();
  expect(gradientControl({ name: "a", required: true }).validate(null)).toBe(REQUIRED);
});

test("dimensions and length check their limits and units", () => {
  const dimensions = dimensionsControl({ name: "d", min: 0, units: ["px"] });
  expect(dimensions.validate({ top: -1, unit: "px" })).toBe("top must be at least 0");
  expect(dimensions.validate({ top: 1, unit: "em" })).toBe("Unit must be one of px");
  expect(dimensions.validate({ top: 1, unit: "px" })).toBeUndefined();

  const length = lengthControl({ name: "l", allowAuto: false });
  expect(length.validate("auto")).toBe("auto is not allowed");
  expect(lengthControl({ name: "l", allowAuto: true }).validate("auto")).toBeUndefined();
  expect(length.validate({ size: 4, unit: "px" })).toBeUndefined();
  expect(length.validate(4)).toBe("Must be a length.");
});

test("a list value control refuses text, and an empty one is an empty list", () => {
  expect(richtextControl({ name: "r" }).validate("text")).toBe("Must be a list of text nodes.");
  expect(richtextControl({ name: "r" }).emptyValue()).toEqual([]);
  expect(galleryControl({ name: "g" }).validate("text")).toBe("Must be a list of picked files.");
  expect(galleryControl({ name: "g", minItems: 2 }).validate([PICKED(1)])).toBe("Choose at least 2");
  expect(galleryControl({ name: "g" }).validate([PICKED(1), PICKED(1)])).toBe("The same file is listed twice");
  expect(galleryControl({ name: "g" }).emptyValue()).toEqual([]);
  expect(filepickerControl({ name: "f" }).validate(PICKED(3))).toBeUndefined();
  expect(filepickerControl({ name: "f" }).validate({ mediaId: 0 })).toBe("Must name a media file");

  const multi = multiselectControl({ name: "m", loadMore: NO_LOAD, search: NO_LOAD });
  expect(multi.validate(["a"])).toBe("Must be a list of options");
  expect(multi.validate([{ value: "a", label: "A" }])).toBeUndefined();
  expect(multi.emptyValue()).toEqual([]);
});

test("an icon control checks the shape of its value only", () => {
  const icon = iconControl({ name: "i" });
  const value = { name: "academic-cap", width: 24, height: 24, color: "" };

  expect(icon.validate(value)).toBeUndefined();
  expect(icon.validate({ ...value, name: "" })).toBeUndefined();
  expect(icon.validate({ ...value, name: "no-such-icon", color: "var(--color-primary)" })).toBeUndefined();

  expect(icon.validate("academic-cap")).toBe("Must be an icon value.");
  expect(icon.validate([value])).toBe("Must be an icon value.");
  expect(icon.validate({ ...value, name: 5 })).toBe("Name must be text");
  expect(icon.validate({ ...value, width: 0 })).toBe("Width must be a whole number of 1 or more");
  expect(icon.validate({ ...value, height: 2.5 })).toBe("Height must be a whole number of 1 or more");
  expect(icon.validate({ ...value, width: "24" })).toBe("Width must be a whole number of 1 or more");
  expect(icon.validate({ ...value, color: 5 })).toBe("Color must be text");
  expect(icon.validate({ name: "academic-cap" })).toBe("Width must be a whole number of 1 or more");
  expect(icon.emptyValue()).toBeNull();
});

test("a search select holds one option", () => {
  const search = searchselectControl({ name: "s", loadMore: NO_LOAD, search: NO_LOAD });
  expect(search.validate("a")).toBe("Must be one option.");
  expect(search.validate({ value: "a", label: "A" })).toBeUndefined();
  expect(search.emptyValue()).toBeNull();
});

test("a repeater checks its limits and each item with the factory of the item", () => {
  const repeater = repeaterControl({
    name: "links",
    itemTitle: "{label}",
    maxItems: 2,
    fields: [
      { key: "label", label: "Label", control: textControl({ name: "label", maxLength: 3 }) },
      { key: "size", control: numberControl({ name: "size", min: 1 }) },
    ],
  });

  expect(repeater.validate("x")).toBe("Must be a list.");
  expect(repeater.validate([{ label: "ab", size: 2 }])).toBeUndefined();
  expect(repeater.validate([{ label: "abcd" }])).toBe("abcd: Label: Must be at most 3 characters");
  expect(repeater.validate([{ size: 0 }])).toBe("1: size: Must be at least 1");
  expect(repeater.validate([{ other: 1 }])).toBe('"other" is not a declared sub-field');
  expect(repeater.validate([{}, {}, {}])).toBe("Must have at most 2 items");
  expect(repeater.validate([1])).toBe("Must be a list of items");
  expect(repeater.emptyValue()).toEqual([]);
});

test("validateFields checks a new type the same way as the browser", () => {
  const fields: FormField[] = [
    { label: "Color", control: colorControl({ name: "color", required: true }) },
    { label: "Shadow", control: boxshadowControl({ name: "shadow" }) },
  ];

  expect(validateFields({ fields }, {}).fieldErrors).toEqual({ color: REQUIRED });
  expect(validateFields({ fields }, { color: "#fff", shadow: "x" }).fieldErrors).toEqual({ shadow: "Must be a box shadow value." });
  expect(validateFields({ fields }, { color: "#fff" }).values).toEqual({ color: "#fff", shadow: null });
});

test("a field with sendInSubmit off is not checked on the server for a new type", () => {
  const fields: FormField[] = [{ label: "Color", sendInSubmit: false, control: colorControl({ name: "color", required: true }) }];

  expect(validateFields({ fields }, {}).fieldErrors).toEqual({});
});

test("NextpressForm renders a repeater of factory items and sends its value", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const fields: FormField[] = [
    {
      label: "Links",
      control: repeaterControl({
        name: "links",
        fields: [{ key: "label", label: "Label", control: textControl({ name: "label", required: true }) }],
      }),
    },
  ];
  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);

  fireEvent.click(screen.getByRole("button", { name: "New item" }));
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Home" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ links: [{ label: "Home" }] });
});

test("NextpressForm renders a color field and sends its value", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const fields: FormField[] = [{ label: "Brand", control: colorControl({ name: "brand", required: true }) }];
  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(REQUIRED)).toBeTruthy();

  fireEvent.change(screen.getByPlaceholderText("—"), { target: { value: "#ff0000" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ brand: "#ff0000" });
});

function PICKED(mediaId: number) {
  return { mediaId, sizes: { full: { key: `m/${mediaId}` } } };
}
