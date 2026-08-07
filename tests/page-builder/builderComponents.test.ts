import { describe, expect, it } from "vitest";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { CORE_PAGE_ELEMENTS } from "NextPress/page-builder/elements/corePageElements";
import { coreElementComponents } from "NextPress/page-builder/coreElementComponents";
import { builderComponents } from "NextPress/page-builder/registry/builderComponents";

describe("builderComponents", () => {
  it("has a canvas component for every core element", () => {
    const missing = CORE_PAGE_ELEMENTS.map((element) => coreElementId(element.name)).filter(
      (id) => !builderComponents[id]
    );
    expect(missing).toEqual([]);
  });

  it("uses the builder twin of coreElementComponents where one exists", () => {
    for (const [id, parts] of Object.entries(coreElementComponents)) {
      if (parts.builderModeComponent) {
        expect(builderComponents[id]).toBe(parts.builderModeComponent);
      }
    }
  });
});
