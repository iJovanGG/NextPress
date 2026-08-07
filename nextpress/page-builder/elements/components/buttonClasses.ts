import { BUTTON_SIZES, BUTTON_VARIANTS, oneOf } from "../basic";

// The look of each class is in the element stylesheet, so a theme restyles every button there.
export function buttonClassName(settings: Record<string, unknown>): string {
  const variant = oneOf(BUTTON_VARIANTS, settings.variant, "primary");
  const size = oneOf(BUTTON_SIZES, settings.size, "md");

  return [
    "np-core-button__link",
    `np-core-button--${variant}`,
    `np-core-button--${size}`,
    settings.fullWidth === true && "np-core-button--full",
  ]
    .filter(Boolean)
    .join(" ");
}
