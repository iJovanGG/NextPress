// The catalog's icons, drawn like the predefined icons: stroked in currentColor.
const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const FORM_ICONS = {
  text: svg(`<path d="M5 7V5.5h14V7M12 5.5v13M9 18.5h6"/>`),
  email: svg(`<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7.5l8 6 8-6"/>`),
  phone: svg(
    `<path d="M6.5 4h3l1.5 4-2 1.5a10 10 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 6a2 2 0 0 1 2-2z"/>`
  ),
  url: svg(
    `<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`
  ),
  textarea: svg(`<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 12.5h8M8 16h4"/>`),
  number: svg(`<path d="M9 4L7.5 20M16.5 4L15 20M5 9h15M4 15h15"/>`),
  checkbox: svg(`<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>`),
  select: svg(`<rect x="3.5" y="7" width="17" height="10" rx="2"/><path d="M7 12h4M14.5 11l2 2 2-2"/>`),
  multiselect: svg(
    `<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7 9l1.2 1.2L10.5 8M13 9h4M7 15l1.2 1.2L10.5 14M13 15h4"/>`
  ),
  radio: svg(`<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>`),
  toggles: svg(`<rect x="3" y="8" width="18" height="8" rx="4"/><circle cx="16.5" cy="12" r="2"/>`),
  date: svg(`<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M8 3.5v4M16 3.5v4M4 10.5h16"/>`),
  time: svg(`<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>`),
  file: svg(`<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5M12 17v-6M9.5 13.5L12 11l2.5 2.5"/>`),
  hidden: svg(
    `<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>`
  ),
};

export type FormIconName = keyof typeof FORM_ICONS;
