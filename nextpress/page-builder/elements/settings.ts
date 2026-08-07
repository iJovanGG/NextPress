import type { ContentField, StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import { elementAddon } from "NextPress/addon-runtime/elementIds";
import { CORE_KEY } from "NextPress/addons/types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { containerSettings, containerStyleSettings } from "./container";
import { accordionSettings, accordionStyleSettings, pageContentSettings, tabsSettings } from "./grouping";
import { htmlSettings, svgSettings, svgStyleSettings } from "./code";
import { iconSettings, iconStyleSettings } from "./icon";
import {
  buttonSettings,
  buttonStyleSettings,
  dividerSettings,
  dividerStyleSettings,
  headingSettings,
  headingStyleSettings,
  spacerSettings,
  spacerStyleSettings,
  textSettings,
} from "./basic";
import {
  carouselSettings,
  carouselStyleSettings,
  counterStyleSettings,
  counterSettings,
  gallerySettings,
  galleryStyleSettings,
  imageSettings,
} from "./media";
import { codeSettings } from "./codeBlock";
import { formSettings, formStyleSettings } from "./form";
import { logoStyleSettings } from "./logo";
import { MENU_NAMES_SOURCE } from "./menuList";
import { videoSettings } from "./video";

// Content fields for the built-in layout elements. Addon elements declare theirs
// in their manifest instead.
export const coreElementSettings: Record<string, ContentField[]> = {
  container: containerSettings,
  heading: headingSettings,
  text: textSettings,
  button: buttonSettings,
  divider: dividerSettings,
  spacer: spacerSettings,
  gallery: gallerySettings,
  carousel: carouselSettings,
  counter: counterSettings,
  accordion: accordionSettings,
  tabs: tabsSettings,
  pagecontent: pageContentSettings,
  image: imageSettings,
  html: htmlSettings,
  svg: svgSettings,
  icon: iconSettings,
  logo: [{ key: "link", type: "boolean", label: "Link to Home", default: true }],
  menu: [{ key: "menu", type: "select", label: "Menu", default: "primary", options: MENU_NAMES_SOURCE }],
  video: videoSettings,
  code: codeSettings,
  form: formSettings,
  taxonomyPages: [
    { key: "perPage", type: "number", label: "Pages per Screen", default: 20, min: 1, max: 100, step: 1 },
  ],
  loginform: [
    { key: "title", type: "text", label: "Heading", default: "Sign in" },
    { key: "description", type: "text", label: "Description", default: "" },
    {
      key: "submitLabel",
      type: "text",
      label: "Button Text",
      default: "Sign in",
    },
    {
      key: "forgotTitle",
      type: "text",
      label: "Forgot Heading",
      default: "Reset your password",
    },
    { key: "forgotDescription", type: "text", label: "Forgot Description", default: "" },
    {
      key: "forgotSubmitLabel",
      type: "text",
      label: "Forgot Button Text",
      default: "Send reset link",
    },
    {
      key: "forgotSentMessage",
      type: "text",
      label: "Forgot Sent Message",
      default: "If an account exists for this email, we sent a link.",
    },
  ],
  resetpasswordform: [
    { key: "title", type: "text", label: "Heading", default: "Choose a new password" },
    { key: "description", type: "text", label: "Description", default: "" },
    { key: "submitLabel", type: "text", label: "Button Text", default: "Set new password" },
  ],
};

// The style fields of the built-in elements that have any.
export const coreElementStyleSettings: Record<string, StyleField[]> = {
  container: containerStyleSettings,
  heading: headingStyleSettings,
  button: buttonStyleSettings,
  divider: dividerStyleSettings,
  spacer: spacerStyleSettings,
  gallery: galleryStyleSettings,
  carousel: carouselStyleSettings,
  counter: counterStyleSettings,
  svg: svgStyleSettings,
  icon: iconStyleSettings,
  logo: logoStyleSettings,
  form: formStyleSettings,
  accordion: accordionStyleSettings,
};

// Takes a prefixed id ("core:image", "blog:commentlist") and resolves it against
// core settings first, then the active plugins' from the registry.
export function elementSettings(id: string): ContentField[] | undefined {
  const addon = elementAddon(id);
  const name = id.slice(id.indexOf(":") + 1);

  if (addon === CORE_KEY) return coreElementSettings[name];

  return nextpressRegistries.elements.get(id)?.settings;
}
