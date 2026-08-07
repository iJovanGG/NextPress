// The form component a plugin may import from `nextpress/exports/form`.
//
// A React component, so it belongs in neither the server nor the client barrel.
// Named exports only -- this barrel IS the allowlist.

export { default as NextpressForm } from "NextPress/forms/client/NextpressForm";
export { default as NextpressFormFields } from "NextPress/forms/client/NextpressFormFields";
export { default as NextpressFormBotDetection } from "NextPress/forms/client/NextpressFormBotDetection";
export { default as NextpressFormSubmitButton } from "NextPress/forms/client/NextpressFormSubmitButton";
export { default as useNextpressForm } from "NextPress/forms/client/useNextpressForm";
export { default as ClassicNextpressForm } from "NextPress/forms/client/ClassicNextpressForm";
export type { NextpressFormProps } from "NextPress/forms/client/NextpressForm";

// The control factories. A form imports only the ones it uses, so its bundle holds only those components.
export { textControl } from "NextPress/components/input-controls/factory/textControl";
export { textareaControl } from "NextPress/components/input-controls/factory/textareaControl";
export { numberControl } from "NextPress/components/input-controls/factory/numberControl";
export { booleanControl } from "NextPress/components/input-controls/factory/booleanControl";
export { selectControl } from "NextPress/components/input-controls/factory/selectControl";
export { radioControl } from "NextPress/components/input-controls/factory/radioControl";
export { togglesControl } from "NextPress/components/input-controls/factory/togglesControl";
export { dateControl } from "NextPress/components/input-controls/factory/dateControl";
export { datetimeControl } from "NextPress/components/input-controls/factory/datetimeControl";
export { timeControl } from "NextPress/components/input-controls/factory/timeControl";
export { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
export { fileuploadControl } from "NextPress/components/input-controls/factory/fileuploadControl";
export { attributesControl } from "NextPress/components/input-controls/factory/attributesControl";
export { htmlControl } from "NextPress/components/input-controls/factory/htmlControl";
export { svgControl } from "NextPress/components/input-controls/factory/svgControl";
export { cssControl } from "NextPress/components/input-controls/factory/cssControl";
export { richtextControl } from "NextPress/components/input-controls/factory/richtextControl";
export { colorControl } from "NextPress/components/input-controls/factory/colorControl";
export { dimensionsControl } from "NextPress/components/input-controls/factory/dimensionsControl";
export { lengthControl } from "NextPress/components/input-controls/factory/lengthControl";
export { gradientControl } from "NextPress/components/input-controls/factory/gradientControl";
export { boxshadowControl } from "NextPress/components/input-controls/factory/boxshadowControl";
export { transformControl } from "NextPress/components/input-controls/factory/transformControl";
export { filterControl } from "NextPress/components/input-controls/factory/filterControl";
export { transitionControl } from "NextPress/components/input-controls/factory/transitionControl";
export { textshadowControl } from "NextPress/components/input-controls/factory/textshadowControl";
export { typographyControl } from "NextPress/components/input-controls/factory/typographyControl";
export { filepickerControl } from "NextPress/components/input-controls/factory/filepickerControl";
export { galleryControl } from "NextPress/components/input-controls/factory/galleryControl";
export { iconControl } from "NextPress/components/input-controls/factory/iconControl";
export { multiselectControl } from "NextPress/components/input-controls/factory/multiselectControl";
export { searchselectControl } from "NextPress/components/input-controls/factory/searchselectControl";
export { repeaterControl } from "NextPress/components/input-controls/factory/repeaterControl";
export type { ControlSettings } from "NextPress/components/input-controls/factory/defineControl";

// A control that an addon makes. The config of the control extends BaseControlConfig from `nextpress/exports/input-controls`.
export { defineCustomControl } from "NextPress/components/input-controls/factory/defineCustomControl";
export type { ControlSettingsOf } from "NextPress/components/input-controls/factory/defineCustomControl";
