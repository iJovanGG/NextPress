// The browser half of nextpress/exports: an IIFE cannot resolve the barrel, so
// the compile script redirects here. `db` and the tables are absent on purpose --
// importing one from a client file should fail loudly.
// What a compiled server action stub calls.
export { callServerAction } from "NextPress/server-actions/callServerAction";
// Also in the server barrel: these are pure functions over a pinned locale and
// UTC, and a date rendered on the server must match the browser's or hydration
// fails.
export {
  formatDate,
  formatDateMedium,
  formatMonthYear,
  formatDateTime,
  formatDateTimeLong,
  formatBytes,
} from "NextPress/helpers/format";

// The date and the time in the format and the time zone of the site. The root
// layout gives the settings, so the server render and the browser agree.
export { useSiteDateFormat } from "NextPress/site-options/SiteSettingsProvider";
export type { SiteDateFormatters } from "NextPress/site-options/SiteSettingsProvider";

// Also in the server barrel: a client element switches the color mode.
export { setModeBodyClass } from "NextPress/exports/setModeBodyClass";
export type { ColorMode } from "NextPress/exports/setModeBodyClass";

// Also in the server barrel: a client element styles its own parts the same way.
export { typographyToCss } from "NextPress/components/input-controls/typography";

// Also in the server barrel: a client element builds the same media URLs.
export { NextpressMedia } from "NextPress/media/NextpressMedia";
export type {
  PickedMedia,
  PickedMediaSize,
  PublicPickedMedia,
} from "NextPress/media/pickedMedia";

// The prop every element gets: "builder" in the canvas, "live" on a page.
export type { DocumentContext } from "NextPress/page-builder/registry/types";

export { ServerException } from "NextPress/server-actions/ServerException";

// A form with the field checks and the submit handling of the Form element.
export { default as NextpressForm } from "NextPress/forms/client/NextpressForm";
export type { NextpressFormProps } from "NextPress/forms/client/NextpressForm";
export type { ChoiceControlHandle, ControlHandle, FormHandle } from "NextPress/forms/shared/formHandles";
export type { SubmissionPayload, SubmitAction, SubmitResult } from "NextPress/forms/shared/sendSubmission";
