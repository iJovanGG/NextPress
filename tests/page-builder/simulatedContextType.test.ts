import { expectTypeOf, test } from "vitest";
import type { RequestPage } from "NextPress/request-store/requestStore";
import type { SimulatedPageContext } from "NextPress/page-builder/types/simulatedContext";

test("the simulated page carries every request page field, with meta in place of options", () => {
  expectTypeOf<keyof SimulatedPageContext["page"]>().toEqualTypeOf<Exclude<keyof RequestPage, "options"> | "meta">();
});
