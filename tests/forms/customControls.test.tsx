// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { SubmitAction } from "NextPress/forms/client/NextpressForm";
import { defineCustomControl, type ControlSettingsOf } from "NextPress/components/input-controls/factory/defineCustomControl";
import { repeaterControl } from "NextPress/components/input-controls/factory/repeaterControl";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import type { BaseControlConfig } from "NextPress/components/input-controls/types";
import { validateFields } from "NextPress/forms/shared/formChecks";
import type { FormField } from "NextPress/forms/shared/formTypes";

afterEach(cleanup);

interface RatingConfig extends BaseControlConfig<number> {
  type: "custom:rating";
  max: number;
}

function Rating({ name, value, onChange, max }: RatingConfig) {
  const stars = Array.from({ length: max }, (_, index) => index + 1);
  return (
    <div>
      <input type="hidden" name={name} value={value ?? ""} />
      {stars.map((star) => (
        <button key={star} type="button" aria-pressed={value === star} onClick={() => onChange(star)}>
          {star} stars
        </button>
      ))}
    </div>
  );
}

function ratingControl(settings: ControlSettingsOf<RatingConfig>) {
  return defineCustomControl<RatingConfig>("custom:rating", settings, {
    component: Rating,
    hasShape: (value) => typeof value === "number",
    shapeError: "Must be a number.",
    rules: (control, value) => (value > control.max ? `Must be at most ${control.max}` : undefined),
    empty: () => null,
  });
}

test("a custom control checks its shape and its rules", () => {
  const rating = ratingControl({ name: "rating", max: 5, required: true });

  expect(rating.validate(undefined)).toBe("This field is required.");
  expect(rating.validate("4")).toBe("Must be a number.");
  expect(rating.validate(9)).toBe("Must be at most 5");
  expect(rating.validate(4)).toBeUndefined();
  expect(ratingControl({ name: "rating", max: 5 }).validate("")).toBeUndefined();
  expect(rating.emptyValue()).toBeNull();
});

test("a custom control keeps its type and its own settings", () => {
  const rating = ratingControl({ name: "rating", max: 5 });

  expect(rating).toMatchObject({ type: "custom:rating", name: "rating", max: 5 });
});

test("a copy of a custom control with other settings checks its own settings", () => {
  const rating = ratingControl({ name: "rating", max: 5 });
  const copy = { ...rating, max: 10 };

  expect(rating.validate(7)).toBe("Must be at most 5");
  expect(copy.validate(7)).toBeUndefined();
});

test("the type of a custom control must have the form custom:name", () => {
  const make = (type: string) => () =>
    defineCustomControl<RatingConfig>(type as "custom:rating", { name: "a", max: 1 }, { component: Rating, hasShape: () => true, shapeError: "", empty: () => null });

  for (const bad of ["rating", "custom:", "custom:Rating", "custom:star_rating", "custom:a b", "text"]) {
    expect(make(bad), bad).toThrow(`A custom control type must match "custom:<name>", got "${bad}".`);
  }
  for (const good of ["custom:rating", "custom:star-rating", "custom:rating2"]) {
    expect(make(good), good).not.toThrow();
  }
});

test("TypeScript rejects a type with no custom prefix and a setting that the config does not have", () => {
  expect(() =>
    defineCustomControl<RatingConfig>(
      // @ts-expect-error the type must start with custom:
      "rating",
      { name: "a", max: 1 },
      { component: Rating, hasShape: () => true, shapeError: "", empty: () => null }
    )
  ).toThrow();
  // @ts-expect-error the config has no such setting
  ratingControl({ name: "a", max: 1, stars: 5 });
  // @ts-expect-error the config needs max
  ratingControl({ name: "a" });
  // @ts-expect-error the handler of a rating control gets a number
  ratingControl({ name: "a", max: 1, onChange: (value: string) => value });
  ratingControl({ name: "a", max: 1, onChange: (value: number | undefined) => void value });
});

test("validateFields checks a custom field with the same rules as the browser", () => {
  const fields: FormField[] = [
    { label: "Name", control: textControl({ name: "name" }) },
    { label: "Rating", control: ratingControl({ name: "rating", max: 5, required: true }) },
  ];

  expect(validateFields({ fields }, { name: "Ann" }).fieldErrors).toEqual({ rating: "This field is required." });
  expect(validateFields({ fields }, { name: "Ann", rating: 9 }).fieldErrors).toEqual({ rating: "Must be at most 5" });
  expect(validateFields({ fields }, { name: "Ann", rating: 4 })).toEqual({ values: { name: "Ann", rating: 4 }, fieldErrors: {} });
});

test("validateFields gives the empty value of a skipped optional custom field", () => {
  const fields: FormField[] = [{ label: "Rating", control: ratingControl({ name: "rating", max: 5 }) }];

  expect(validateFields({ fields }, {}).values).toEqual({ rating: null });
});

test("NextpressForm renders a custom field with its label, description and error, and sends its value", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const seen: unknown[] = [];
  const fields: FormField[] = [
    {
      label: "Your rating",
      description: ["Five is best."],
      control: ratingControl({ name: "rating", max: 5, required: true, onChange: (value) => void seen.push(value) }),
    },
  ];
  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);

  expect(screen.getByText("Your rating")).toBeTruthy();
  expect(screen.getByText("Five is best.")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("This field is required.")).toBeTruthy();
  expect(action).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "4 stars" }));
  expect(seen).toEqual([4]);

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ rating: 4 });
});

test("NextpressForm sends the empty value of a skipped optional custom field", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const fields: FormField[] = [{ label: "Rating", control: ratingControl({ name: "rating", max: 5 }) }];
  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ rating: null });
});

test("a custom control is an item field of a repeater", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const reviews = repeaterControl({
    name: "reviews",
    fields: [{ key: "score", label: "Score", control: ratingControl({ name: "score", max: 5 }) }],
  });
  const fields: FormField[] = [{ label: "Reviews", control: reviews }];

  expect(reviews.validate([{ score: 3 }])).toBeUndefined();
  expect(reviews.validate([{ score: 9 }])).toBe("Item 1: Score: Must be at most 5");
  expect(reviews.validate([{ score: "x" }])).toBe("Item 1: Score: Must be a number.");

  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);
  fireEvent.click(screen.getByRole("button", { name: "New item" }));
  fireEvent.click(await screen.findByRole("button", { name: "3 stars" }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ reviews: [{ score: 3 }] });
});
