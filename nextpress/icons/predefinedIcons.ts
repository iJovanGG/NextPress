// The icons an "icon:<name>" value may name, stroked in currentColor. Kept as
// SVG code, as an addon's own icons arrive that way.
const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const PREDEFINED_ICONS = {
  grid: svg(
    `<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>`
  ),
  page: svg(
    `<path d="M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5z"/><path d="M14 3.5v4h4M9 12h6M9 15.5h4"/>`
  ),
  file: svg(
    `<path d="M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5z"/><path d="M14 3.5v4h4"/>`
  ),
  docs: svg(
    `<path d="M9 3.5h6.5L19.5 7.5v10a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 9 3.5z"/><path d="M4.5 7.5V19a1.5 1.5 0 0 0 1.5 1.5h9M11 10.5h5M11 14h5"/>`
  ),
  folder: svg(
    `<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z"/>`
  ),
  box: svg(
    `<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12h4"/>`
  ),
  "box-cube": svg(
    `<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>`
  ),
  calendar: svg(
    `<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>`
  ),
  chat: svg(
    `<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4z"/>`
  ),
  envelope: svg(
    `<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>`
  ),
  "mail-line": svg(
    `<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6M3.5 18l6-5.5M20.5 18l-6-5.5"/>`
  ),
  group: svg(
    `<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="16.5" cy="9" r="2.5"/><path d="M16 14a4.5 4.5 0 0 1 4.5 4.5"/>`
  ),
  "user-circle": svg(
    `<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.2a6 6 0 0 1 11 0"/>`
  ),
  lock: svg(
    `<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3M12 14.5v2"/>`
  ),
  "pie-chart": svg(
    `<path d="M11 4a8.5 8.5 0 1 0 9 9h-9z"/><path d="M14 3.5a7 7 0 0 1 6.5 6.5H14z"/>`
  ),
  "plug-in": svg(
    `<path d="M9 3v4M15 3v4M12 16.5V21"/><path d="M6.5 7h11v4a5.5 5.5 0 0 1-11 0z"/>`
  ),
  table: svg(
    `<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M10 9.5v10"/>`
  ),
  task: svg(
    `<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M7.5 12l3 3 6-6"/>`
  ),
  list: svg(
    `<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2"/>`
  ),
  pencil: svg(`<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13.5 6.5l4 4"/>`),
  videos: svg(
    `<rect x="3" y="5.5" width="13" height="13" rx="2"/><path d="M16 10l5-3v10l-5-3"/>`
  ),
  bolt: svg(`<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>`),
  "paper-plane": svg(`<path d="M21 3L3 10.5l7 3 3 7z"/><path d="M10 13.5L21 3"/>`),
  time: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`),
  "dollar-line": svg(
    `<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.5c0-1.1-1.1-2-2.5-2s-2.5.9-2.5 2 1.1 1.7 2.5 2 2.5.9 2.5 2-1.1 2-2.5 2-2.5-.9-2.5-2M12 6v1.5M12 16.5V18"/>`
  ),
  "shooting-star": svg(
    `<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>`
  ),
  image: svg(
    `<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="15.5" cy="9" r="1.75"/><path d="M3.5 17.5l5-6 3.5 4 2-2.25 6.5 5.25"/>`
  ),
  globe: svg(
    `<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><ellipse cx="12" cy="12" rx="3.75" ry="8.5"/>`
  ),
  gear: svg(
    `<path d="M18.3 10.4L20.7 10.8L20.7 13.2L18.3 13.6L17.6 15.3L19 17.3L17.3 19L15.3 17.6L13.6 18.3L13.2 20.7L10.8 20.7L10.4 18.3L8.7 17.6L6.7 19L5 17.3L6.4 15.3L5.7 13.6L3.3 13.2L3.3 10.8L5.7 10.4L6.4 8.7L5 6.7L6.7 5L8.7 6.4L10.4 5.7L10.8 3.3L13.2 3.3L13.6 5.7L15.3 6.4L17.3 5L19 6.7L17.6 8.7z"/><circle cx="12" cy="12" r="2.5"/>`
  ),
  section: svg(
    `<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 8.5h17M3.5 15.5h17"/>`
  ),
  row: svg(
    `<rect x="3.5" y="7.5" width="17" height="9" rx="1.5"/><path d="M9.2 7.5v9M14.8 7.5v9"/>`
  ),
  column: svg(`<rect x="8" y="3.5" width="8" height="17" rx="1.5"/>`),
  header: svg(`<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9h17M6.5 6.5h4"/>`),
  footer: svg(`<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 15h17M6.5 17.5h4"/>`),
  heading: svg(`<path d="M6 5v14M18 5v14M6 12h12"/>`),
  text: svg(`<path d="M4 6.5h16M4 11h16M4 15.5h16M4 20h10"/>`),
  button: svg(`<rect x="3.5" y="8" width="17" height="8" rx="4"/><path d="M8.5 12h7"/>`),
  divider: svg(`<path d="M3.5 12h6M14.5 12h6"/><circle cx="12" cy="12" r="1"/>`),
  card: svg(`<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M4.5 12h15M8 16h5"/>`),
  accordion: svg(`<rect x="3.5" y="4" width="17" height="4" rx="1"/><rect x="3.5" y="10" width="17" height="4" rx="1"/><path d="M3.5 18h17"/>`),
  tabs: svg(`<path d="M3.5 9V6.5h6V9M9.5 9V6.5h6V9"/><rect x="3.5" y="9" width="17" height="11" rx="1.5"/>`),
  spacer: svg(`<path d="M12 3.5v17M8.5 7L12 3.5 15.5 7M8.5 17l3.5 3.5 3.5-3.5"/>`),
  gallery: svg(`<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>`),
  carousel: svg(`<rect x="6.5" y="5.5" width="11" height="13" rx="1.5"/><path d="M3 9v6M21 9v6"/>`),
  counter: svg(`<path d="M9 4L7.5 20M16.5 4L15 20M5 9h15M4 15h15"/>`),
  binary: svg(
    `<path d="M5.5 6.5L8 4v7M13.5 15.5L16 13v7"/><rect x="13.5" y="4" width="5" height="7" rx="2.5"/><rect x="5.5" y="13" width="5" height="7" rx="2.5"/>`
  ),
  brush: svg(
    `<path d="M19.5 4.5l-8 8"/><path d="M11.5 12.5c-2-1-4.5 0-5 2.5-.4 2-1.5 3-3 3.5 3 1.5 7.5 1 8.5-2.5.5-1.5.5-2.5-.5-3.5z"/>`
  ),
};

export type IconName = keyof typeof PREDEFINED_ICONS;

export function isIconName(name: string): name is IconName {
  return Object.hasOwn(PREDEFINED_ICONS, name);
}
