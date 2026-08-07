// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import BoxShadowControl from "NextPress/components/input-controls/components/BoxShadowControl";
import FilterControl from "NextPress/components/input-controls/components/FilterControl";
import TransformControl from "NextPress/components/input-controls/components/TransformControl";
import type {
  BoxShadowValue,
  FilterValue,
  TransformValue,
} from "NextPress/components/input-controls/types";

afterEach(cleanup);

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("boxshadow", () => {
  function setup(value?: BoxShadowValue) {
    const onChange = vi.fn();
    render(<BoxShadowControl type="boxshadow" name="boxShadow" value={value} onChange={onChange} />);
    return onChange;
  }

  test("each part writes into one value", () => {
    const onChange = setup({ y: 4 });

    type("Spread", "2");
    expect(onChange).toHaveBeenLastCalledWith({ y: 4, spread: 2 });
  });

  test("inset is stored when checked and removed when unchecked", () => {
    const onChange = setup({ y: 4 });
    fireEvent.click(screen.getByLabelText("Inset"));
    expect(onChange).toHaveBeenLastCalledWith({ y: 4, inset: true });

    cleanup();
    const onUncheck = setup({ y: 4, inset: true });
    fireEvent.click(screen.getByLabelText("Inset"));
    expect(onUncheck).toHaveBeenLastCalledWith({ y: 4 });
  });

  test("clearing every part stores nothing", () => {
    const onChange = setup({ blur: 8 });
    type("Blur", "");
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});

describe("transform", () => {
  function setup(value?: TransformValue) {
    const onChange = vi.fn();
    render(<TransformControl type="transform" name="transform" value={value} onChange={onChange} />);
    return onChange;
  }

  test("a move stores a size with a unit", () => {
    const onChange = setup();

    type("Move X unit", "%");
    type("Move X", "50");
    expect(onChange).toHaveBeenLastCalledWith({ moveX: { size: 50, unit: "%" } });
  });

  test("rotate, scale, skew and the origin write into one value", () => {
    const onChange = setup({ rotate: 10 });

    type("Scale", "1.5");
    expect(onChange).toHaveBeenLastCalledWith({ rotate: 10, scale: 1.5 });

    type("Origin", "bottom right");
    expect(onChange).toHaveBeenLastCalledWith({ rotate: 10, origin: "bottom right" });
  });

  test("the origin has 9 points", () => {
    setup();
    const options = Array.from((screen.getByLabelText("Origin") as HTMLSelectElement).options, (o) => o.value);
    expect(options.filter(Boolean)).toHaveLength(9);
  });

  test("clearing every part stores nothing", () => {
    const onChange = setup({ skewX: 5 });
    type("Skew X °", "");
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});

describe("filter", () => {
  function setup(value?: FilterValue) {
    const onChange = vi.fn();
    render(<FilterControl type="filter" name="filter" value={value} onChange={onChange} />);
    return onChange;
  }

  test("each part writes into one value", () => {
    const onChange = setup({ blur: 2 });

    type("Hue °", "90");
    expect(onChange).toHaveBeenLastCalledWith({ blur: 2, hue: 90 });
  });

  test("clearing every part stores nothing", () => {
    const onChange = setup({ contrast: 120 });
    type("Contrast", "");
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
