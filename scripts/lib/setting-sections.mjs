// JavaScript puts integer-like keys first, so such a key breaks the map order.
const SECTION_KEY = /^[A-Za-z][\w-]*$/;

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// The `sections` of one page element, cleaned so that each
// setting names a defined section and each section has a setting. A setting
// whose section is removed stays, and shows above the sections.
export function cleanSections(entry, owner, warn) {
  if (!isPlainObject(entry)) return entry;

  const { sections: declared, ...rest } = entry;
  let sections = {};
  const invalid = new Set();

  if (declared !== undefined && !isPlainObject(declared)) {
    warn(`${owner}: "sections" is not an object -- removed`);
  } else {
    for (const [key, label] of Object.entries(declared ?? {})) {
      if (!SECTION_KEY.test(key)) {
        warn(`${owner}: section key "${key}" is not a valid name -- section removed`);
        invalid.add(key);
      } else if (typeof label !== "string" || label.trim() === "") {
        warn(`${owner}: section "${key}" has no label -- section removed`);
        invalid.add(key);
      } else {
        sections[key] = label;
      }
    }
  }

  // One map serves the content fields and the style fields.
  const withDefinedSections = (list) =>
    Array.isArray(list)
      ? list.map((setting) => {
          if (!isPlainObject(setting) || setting.section === undefined) return setting;
          if (Object.hasOwn(sections, setting.section)) return setting;

          const reason = invalid.has(setting.section) ? "is not valid" : "is not defined";
          warn(`${owner}: section "${setting.section}" ${reason} -- section removed from "${setting.key}"`);
          const kept = { ...setting };
          delete kept.section;
          return kept;
        })
      : list;

  const settings = withDefinedSections(entry.settings);
  const styleSettings = withDefinedSections(entry.styleSettings);

  const used = new Set(
    [settings, styleSettings].flatMap((list) => (Array.isArray(list) ? list : [])).map((setting) => setting?.section)
  );
  sections = Object.fromEntries(
    Object.entries(sections).filter(([key]) => {
      if (used.has(key)) return true;
      warn(`${owner}: section "${key}" is not used by any setting -- section removed`);
      return false;
    })
  );

  const cleaned = {
    ...rest,
    ...(settings === undefined ? {} : { settings }),
    ...(styleSettings === undefined ? {} : { styleSettings }),
  };
  return Object.keys(sections).length > 0 ? { ...cleaned, sections } : cleaned;
}
