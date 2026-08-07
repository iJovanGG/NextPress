import type { AddonPageElement } from "NextPress/registries/types/elements";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import { coreElementSettings, coreElementStyleSettings } from "./settings";
import { containerSections } from "./container";

// Plain data, so registerCore can register it from instrumentation. The
// components are in coreElementComponents.ts, which only the RSC graph imports.
const ELEMENTS: AddonPageElement[] = [
  {
    name: "container",
    label: "Container",
    icon: "section",
    category: "Structural",
    hasChildren: true,
    childrenType: "*",
    agentCreateHint:
      "Set flexDirection on each new container: row for children side by side, column for children below each other. Do not put a single container inside another container, unless the inner one has its own settings. The page CSS can give a container a default padding, and a gap between its children. get_settings does not show them, but measure_node does. Each nested container adds its padding again: set the padding and the gap of each container to the spacing of the design.",
    settings: coreElementSettings.container,
    styleSettings: coreElementStyleSettings.container,
    sections: containerSections,
  },
  // A template's editable region. Nesting is forbidden -- an inner region's
  // content could never be addressed.
  {
    name: "pagecontent",
    label: "Page Content",
    icon: "page",
    hasChildren: true,
    childrenExclude: [REGION_ELEMENT_ID],
    settings: coreElementSettings.pagecontent,
  },
  {
    name: "image",
    label: "Image",
    icon: "image",
    settings: coreElementSettings.image,
  },
  {
    name: "logo",
    label: "Logo",
    icon: "image",
    agentDescription: "The logo and the dark logo of the site, set in the general options. Only the link is set here.",
    settings: coreElementSettings.logo,
    styleSettings: coreElementStyleSettings.logo,
  },
  {
    name: "menu",
    label: "Menu List",
    icon: "list",
    agentDescription: "A plain list of the links of one menu, with the sub menus nested.",
    settings: coreElementSettings.menu,
  },
  { name: "video", label: "Video", icon: "videos", settings: coreElementSettings.video },
  {
    name: "code",
    label: "Code",
    icon: "binary",
    agentDescription: "A block of code with colors and line numbers. Set the language to color it.",
    settings: coreElementSettings.code,
  },
  { name: "html", label: "HTML", icon: "file", settings: coreElementSettings.html },
  {
    name: "svg",
    label: "SVG",
    icon: "brush",
    settings: coreElementSettings.svg,
    styleSettings: coreElementStyleSettings.svg,
  },
  {
    name: "icon",
    label: "Icon",
    icon: "shooting-star",
    agentDescription: "One icon from the Heroicons library, with its size and color. It can link to a page. The icons come in an outline and a solid variant: the outline icon has the plain Heroicons name, such as \"academic-cap\", and the solid icon adds the suffix \"-solid\", such as \"academic-cap-solid\". An outline icon has a stroke width, 1.5 by default. A solid icon has none.",
    settings: coreElementSettings.icon,
    styleSettings: coreElementStyleSettings.icon,
  },
  {
    name: "heading",
    label: "Heading",
    icon: "heading",
    settings: coreElementSettings.heading,
    styleSettings: coreElementStyleSettings.heading,
  },
  { name: "text", label: "Text", icon: "text", settings: coreElementSettings.text },
  {
    name: "button",
    label: "Button",
    icon: "button",
    settings: coreElementSettings.button,
    styleSettings: coreElementStyleSettings.button,
  },
  {
    name: "divider",
    label: "Divider",
    icon: "divider",
    settings: coreElementSettings.divider,
    styleSettings: coreElementStyleSettings.divider,
  },
  {
    name: "spacer",
    label: "Spacer",
    icon: "spacer",
    settings: coreElementSettings.spacer,
    styleSettings: coreElementStyleSettings.spacer,
  },
  {
    name: "gallery",
    label: "Gallery",
    icon: "gallery",
    settings: coreElementSettings.gallery,
    styleSettings: coreElementStyleSettings.gallery,
  },
  {
    name: "carousel",
    label: "Image Carousel",
    icon: "carousel",
    settings: coreElementSettings.carousel,
    styleSettings: coreElementStyleSettings.carousel,
  },
  {
    name: "counter",
    label: "Counter",
    icon: "counter",
    settings: coreElementSettings.counter,
    styleSettings: coreElementStyleSettings.counter,
  },
  {
    name: "taxonomyPages",
    label: "Taxonomy Pages",
    icon: "card",
    category: "Content",
    agentDescription:
      "On a taxonomy archive, cards of the pages of the term and its descendants, with a numbered pager. It shows nothing on other pages.",
    settings: coreElementSettings.taxonomyPages,
  },
  {
    name: "accordion",
    label: "Accordion",
    icon: "accordion",
    settings: coreElementSettings.accordion,
    styleSettings: coreElementStyleSettings.accordion,
  },
  { name: "tabs", label: "Tabs", icon: "tabs", settings: coreElementSettings.tabs },
  // It owns a whole form rather than composing separate field elements: nothing
  // passes context down the tree, so split fields could not share a submit
  // handler.
  {
    name: "loginform",
    label: "Login Form",
    icon: "lock",
    category: "Authentication",
    requiredRoles: ["admin"],
    settings: coreElementSettings.loginform,
  },
  {
    name: "form",
    label: "Form",
    icon: "task",
    category: "Interactive",
    settings: coreElementSettings.form,
    styleSettings: coreElementStyleSettings.form,
  },
  {
    name: "resetpasswordform",
    label: "Reset Password Form",
    icon: "lock",
    category: "Authentication",
    requiredRoles: ["admin"],
    settings: coreElementSettings.resetpasswordform,
  },
  // The active theme's header and footer.
  { name: "header", label: "Header", icon: "header", category: "Theme Parts", requiredRoles: ["admin"] },
  { name: "footer", label: "Footer", icon: "footer", category: "Theme Parts", requiredRoles: ["admin"] },
];

// An element with no category of its own is "Basic".
export const CORE_PAGE_ELEMENTS: AddonPageElement[] = ELEMENTS.map((element) => ({
  category: "Basic",
  ...element,
}));
