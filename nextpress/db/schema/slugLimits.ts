// What the slug column holds, and what the input accepts. The reserve is what a
// suffix needs: `-2` through `-99`, so a hundred copies of a maximum-length slug
// fit without the base being trimmed.
export const SLUG_MAX_LENGTH = 255;
export const SLUG_SUFFIX_RESERVE = 3;
export const SLUG_INPUT_MAX_LENGTH = SLUG_MAX_LENGTH - SLUG_SUFFIX_RESERVE;
