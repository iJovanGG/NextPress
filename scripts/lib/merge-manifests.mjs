import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  CAPABILITY_STEMS,
  CORE_CAPABILITY_NAMES,
  DEFAULT_CAPABILITY_TYPE,
  DEFAULT_TAXONOMY_CAPABILITY,
  TAXONOMY_CAPABILITY_KEYS,
  capabilityDeclarations,
  capabilityNames,
} from "../../nextpress/authorization/capabilityNames.mjs";
import { OUTSIDE_URL } from "../../nextpress/head/outsideUrl.mjs";

const CORE_CAPABILITIES = new Set(CORE_CAPABILITY_NAMES);

// One table drives everything: the merge, the validation, and the generated
// AddonManifest type. A new manifest key is added here and nowhere else.
//
//   identity  -- root-only. Describes the plugin as a whole, so a fragment
//                claiming it is a mistake, not a merge.
//   singleton -- one value, from the root or exactly one fragment. Two
//                declarations have no defensible winner, so it throws.
//   array     -- concatenated in walk order. Path-bearing fields listed in
//                `prependFields` get the fragment's folder prepended, and
//                `handlerFields` does the same inside a "file:...;function:..."
//                value. `urlFields` does the same unless the value is an
//                outside URL, and `urlListFields` for each string of an array. `fileFields` maps an object field to the keys inside it
//                whose value may be "file:<path>"; `fileValueFields` lists the
//                entry's own fields whose value may be. `nestedPathFields` maps
//                an object field to the keys inside it that hold a plain path.
//
// `unique` names the field checked for duplicates across the merged result,
// after prepending. The matching TypeScript shape is hand-kept in
// nextpress/addons/manifest.ts.
export const MANIFEST_KEYS = {
  name: { class: "identity" },
  description: { class: "identity", optional: true },
  author: { class: "identity", optional: true },
  version: { class: "identity", optional: true },
  // "plugin" or "theme". The compiler requires it; the merge does not.
  type: { class: "identity", optional: true },
  // Display name. Falls back to name.
  label: { class: "identity", optional: true },
  // Theme-only. Compiled like a pageElement without a name.
  header: { class: "identity", optional: true },
  footer: { class: "identity", optional: true },
  // Theme-only. A list of default layouts, by page type or by taxonomy, and of
  // default special page content, by special type.
  layoutDefaults: { class: "identity", optional: true },
  archiveLayoutDefaults: { class: "identity", optional: true },
  specialPageDefaults: { class: "identity", optional: true },
  // Theme-only. An image path relative to src/, copied as an asset.
  screenshot: { class: "identity", optional: true },

  migrations: { class: "singleton", optional: true, isPath: true },

  pageElements: {
    class: "array",
    optional: true,
    prependFields: ["renderFile"],
    urlListFields: ["requiredStylesheets"],
    handlerFields: ["loadData"],
    fileValueFields: ["icon"],
    unique: "name",
  },
  clientComponents: {
    class: "array",
    optional: true,
    prependFields: ["renderFile"],
    unique: "name",
  },
  adminMenuPages: {
    class: "array",
    optional: true,
    prependFields: ["filePath"],
    fileValueFields: ["icon"],
    // Both admin keys share one URL space, so uniqueness is checked across
    // them together rather than per key.
    pathField: "path",
    // subPages are hoisted into adminMenuSubPages, carrying their parent's
    // key and its path prefix, so the runtime only ever sees two flat arrays.
    flatten: splitAdminMenuPage,
  },
  adminMenuSubPages: {
    class: "array",
    optional: true,
    prependFields: ["filePath"],
    pathField: "path",
  },
  apiRoutes: {
    class: "array",
    optional: true,
    handlerFields: ["handler"],
    unique: "path",
  },
  functionalMenuItems: {
    class: "array",
    optional: true,
    handlerFields: ["function"],
    unique: "name",
  },
  capabilities: {
    class: "array",
    optional: true,
    unique: "name",
  },
  roles: {
    class: "array",
    optional: true,
    unique: "name",
    // A capabilityType here is shorthand for the names it grants: expanded
    // into this role's own capabilities and dropped, so nothing downstream
    // needs to know the shorthand existed.
    flatten: splitRole,
  },
  pageTypes: {
    class: "array",
    optional: true,
    unique: "name",
    fileValueFields: ["adminMenuIcon"],
    // A plain path inside an object field, relative to the fragment.
    nestedPathFields: { layout: ["content", "styles"], pageTemplate: ["content", "styles"] },
    // Groups and options may be authored inside the type they belong to. Both
    // are promoted to their own keys with the enclosing type stamped on, so
    // nesting is an authoring convenience the runtime never sees.
    flatten: splitPageType,
  },
  pageOptionGroups: {
    class: "array",
    optional: true,
    // No `unique`: two addons contributing to one tab merge by name, which is
    // the point of groups.
    flatten: splitOptionGroup,
  },
  pageOptions: {
    class: "array",
    optional: true,
    // A select field's own choices. Keys are unique per type and owner rather
    // than globally, so that check belongs to the registry, which knows both.
    handlerFields: ["options"],
  },
  taxonomies: {
    class: "array",
    optional: true,
    unique: "name",
    fileValueFields: ["adminMenuIcon"],
    nestedPathFields: { archiveLayout: ["content", "styles"] },
    // Fills every capability key the taxonomy leaves out, so the runtime always
    // has all four.
    flatten: splitTaxonomy,
  },
  termOptions: {
    class: "array",
    optional: true,
    // A select field's own choices, as for pageOptions.
    handlerFields: ["options"],
  },
  taxonomyOptions: {
    class: "array",
    optional: true,
    handlerFields: ["options"],
  },
  mailTemplates: {
    class: "array",
    optional: true,
    unique: "name",
    fileFields: { defaultContent: ["html", "text"] },
  },
  // `topLevel` keys apply to the whole page, so one inside another entry is a
  // mistake that nothing would read.
  stylesheets: {
    class: "array",
    optional: true,
    topLevel: true,
    urlFields: ["url"],
    handlerFields: ["process"],
    unique: "name",
  },
  // Keyed by location, metaType and metaKey; the registry checks that key.
  metaTags: {
    class: "array",
    optional: true,
    topLevel: true,
    handlerFields: ["process"],
  },
  topbarItems: {
    class: "array",
    optional: true,
    topLevel: true,
    handlerFields: ["process"],
    unique: "name",
  },
  specialPages: {
    class: "array",
    optional: true,
    topLevel: true,
    unique: "name",
    nestedPathFields: { defaultContent: ["content", "styles"] },
  },
  colors: {
    class: "array",
    optional: true,
    topLevel: true,
    unique: "name",
  },
};

const TOP_LEVEL_KEYS = Object.keys(MANIFEST_KEYS).filter((key) => MANIFEST_KEYS[key].topLevel);

// A page's subPages become standalone entries under adminMenuSubPages, each
// stamped with the key it hangs under and its parent's path prefix. Hoisted
// here rather than in `relocate` because flattening runs first, so the join
// has to happen where the parent is still in scope.
function splitAdminMenuPage(entry, where) {
  const { subPages, ...page } = entry;

  if (typeof page.menuLabel !== "string" || page.menuLabel === "") {
    throw new Error(
      `${where}: adminMenuPages[] "${page.path}" needs a non-empty menuLabel -- a top-level item is always listed`
    );
  }

  const parentKey = page.adminMenuKey ?? undefined;

  return {
    adminMenuPages: [page],
    adminMenuSubPages: nestedSubPages(subPages, page, parentKey, where),
  };
}

// The parent's path prefixes each child's, as nesting implies. A standalone
// adminMenuSubPages entry gets no such join: its path is written in full.
function nestedSubPages(subPages, page, parentKey, where) {
  if (subPages === undefined) return [];
  if (!Array.isArray(subPages)) {
    throw new Error(`${where}: adminMenuPages[] "${page.path}" subPages must be an array`);
  }

  return subPages.map((child) => {
    if (child === null || typeof child !== "object") {
      throw new Error(`${where}: adminMenuPages[] "${page.path}" subPages entries must be objects`);
    }
    const joined =
      typeof child.path === "string" && typeof page.path === "string" && page.path !== ""
        ? `${page.path}/${child.path}`
        : child.path;

    return {
      ...child,
      path: joined,
      // An explicit parentKey on a nested child still wins: it is how a page
      // authored inside one item attaches somewhere else.
      ...(child.parentKey || parentKey ? { parentKey: child.parentKey ?? parentKey } : {}),
    };
  });
}

// Promotion, declared beside the keys it moves entries between. Each returns
// the entry stripped of its nested arrays, plus what those arrays contained
// under the key it belongs in. Applied before `relocate`, so a promoted entry
// still picks up its own key's path handling.
function splitPageType(entry, where) {
  const { pageOptionGroups, pageOptions, ...pageType } = entry;

  return {
    pageTypes: [pageType],
    pageOptionGroups: nested(pageOptionGroups, pageType.name, where, "pageOptionGroups"),
    pageOptions: nested(pageOptions, pageType.name, where, "pageOptions"),
    // capabilityType stays on the type, unlike the nested arrays above: it is
    // the type's identity, and the runtime resolves its names from it. A type
    // declaring none inherits the core set, which already exists.
    capabilities: declaredFor(pageType, where),
  };
}

// The seven a page type's capabilityType contributes to `capabilities[]`.
function declaredFor(pageType, where) {
  if (pageType.capabilityType === undefined) return [];

  if (typeof pageType.capabilityType !== "string" || pageType.capabilityType === "") {
    throw new Error(`${where}: pageTypes[].capabilityType must be a non-empty string`);
  }

  const label = pageType.pluralLabel ?? pageType.label ?? pageType.name;

  return capabilityDeclarations(pageType.capabilityType, label);
}

// A role's capabilityType is shorthand for the names it grants, so it is spent
// here rather than shipped: the compiled role is one a developer could have
// written by hand. A bare string grants all seven, an object selects.
function splitRole(entry, where) {
  const { capabilityType, ...role } = entry;

  if (capabilityType === undefined) return { roles: [role] };

  return {
    roles: [
      {
        ...role,
        capabilities: [
          ...(role.capabilities ?? []),
          ...grantedBy(capabilityType, role.name, where),
        ],
      },
    ],
  };
}

function grantedBy(capabilityType, roleName, where) {
  if (typeof capabilityType === "string") return capabilityNames(capabilityType);

  if (typeof capabilityType !== "object" || capabilityType === null) {
    throw new Error(
      `${where}: roles[] "${roleName}" capabilityType must be a string or an object`
    );
  }

  const { capabilityType: name, primitives } = capabilityType;

  if (typeof name !== "string" || name === "") {
    throw new Error(
      `${where}: roles[] "${roleName}" capabilityType.capabilityType must be a non-empty string`
    );
  }

  if (primitives === undefined) return capabilityNames(name);

  if (!Array.isArray(primitives)) {
    throw new Error(
      `${where}: roles[] "${roleName}" capabilityType.primitives must be an array`
    );
  }

  return primitives.map((stem) => {
    if (!CAPABILITY_STEMS.includes(stem)) {
      throw new Error(
        `${where}: roles[] "${roleName}" unknown primitive "${stem}" -- one of ${CAPABILITY_STEMS.join(", ")}`
      );
    }
    return `${stem}_${name}`;
  });
}

function splitTaxonomy(authored, where) {
  const { termOptions, taxonomyOptions, ...entry } = authored;
  const declared = entry.capabilities ?? {};

  if (typeof declared !== "object" || declared === null || Array.isArray(declared)) {
    throw new Error(`${where}: taxonomies[] "${entry.name}" capabilities must be an object`);
  }

  const capabilities = {};
  for (const key of TAXONOMY_CAPABILITY_KEYS) {
    const name = declared[key] ?? DEFAULT_TAXONOMY_CAPABILITY;
    if (typeof name !== "string" || name === "") {
      throw new Error(
        `${where}: taxonomies[] "${entry.name}" capabilities.${key} must be a non-empty string`
      );
    }
    capabilities[key] = name;
  }
  for (const key of Object.keys(declared)) {
    if (!TAXONOMY_CAPABILITY_KEYS.includes(key)) {
      throw new Error(
        `${where}: taxonomies[] "${entry.name}" unknown capability key "${key}" -- one of ${TAXONOMY_CAPABILITY_KEYS.join(", ")}`
      );
    }
  }

  return {
    taxonomies: [{ ...entry, capabilities }],
    termOptions: nestedOptions("termOptions", termOptions, entry.name, where),
    taxonomyOptions: nestedOptions("taxonomyOptions", taxonomyOptions, entry.name, where),
  };
}

// A nested option's target is the taxonomy enclosing it. `manifestKey` only
// names the list in an error.
function nestedOptions(manifestKey, options, taxonomy, where) {
  if (options === undefined) return [];
  if (!Array.isArray(options)) {
    throw new Error(`${where}: taxonomies[].${manifestKey} must be an array`);
  }

  return options.map((option) => {
    if (option?.taxonomy !== undefined) {
      throw new Error(
        `${where}: ${manifestKey}[] nested in "${taxonomy}" may not declare taxonomy -- the taxonomy it is nested in is the one it extends`
      );
    }
    return { ...option, taxonomy };
  });
}

// A taxonomy's custom capability names become capabilities[] entries, unless
// core or the addon already declares them. Runs on the merged result, since two
// taxonomies may share one name.
function declareTaxonomyCapabilities(merged, arrayProvenance) {
  const known = new Set((merged.capabilities ?? []).map((capability) => capability?.name));
  const taxonomyFolders = arrayProvenance.get("taxonomies") ?? [];
  const added = [];
  const addedFolders = [];

  (merged.taxonomies ?? []).forEach((taxonomy, index) => {
    const label = taxonomy.pluralLabel ?? taxonomy.label ?? taxonomy.name;
    for (const key of TAXONOMY_CAPABILITY_KEYS) {
      const name = taxonomy.capabilities?.[key];
      if (typeof name !== "string" || CORE_CAPABILITIES.has(name) || known.has(name)) continue;
      known.add(name);
      added.push({ name, label: `${key[0].toUpperCase()}${key.slice(1)} ${label}` });
      addedFolders.push(taxonomyFolders[index]);
    }
  });

  if (added.length === 0) return;
  merged.capabilities = [...(merged.capabilities ?? []), ...added];
  arrayProvenance.set("capabilities", [...(arrayProvenance.get("capabilities") ?? []), ...addedFolders]);
}

function splitOptionGroup(entry, where) {
  const { options, ...group } = entry;

  if (options !== undefined && !Array.isArray(options)) {
    throw new Error(`${where}: pageOptionGroups[].options must be an array`);
  }

  return {
    pageOptionGroups: [group],
    // The group's own pageType carries down: an option cannot belong to a
    // different type than the tab it renders in.
    pageOptions: (options ?? []).map((option) => ({
      ...option,
      pageType: group.pageType,
      group: group.name,
    })),
  };
}

// A nested entry's target is the type enclosing it, so declaring one would be
// an extension written where none can be expressed.
function nested(entries, pageType, where, key) {
  if (entries === undefined) return [];
  if (!Array.isArray(entries)) {
    throw new Error(`${where}: pageTypes[].${key} must be an array`);
  }

  return entries.map((entry) => {
    if (entry?.pageType !== undefined) {
      throw new Error(
        `${where}: ${key}[] nested in "${pageType}" may not declare pageType -- the type it is nested in is the one it extends`
      );
    }
    return { ...entry, pageType };
  });
}

// Not walked for fragments. `migrations` holds generated SQL and a meta/
// journal; node_modules and dotfolders are never plugin source.
const SKIP_DIRS = new Set(["migrations", "node_modules"]);

function isSkipped(name) {
  return SKIP_DIRS.has(name) || name.startsWith(".");
}

// Joins a fragment's folder onto a declared path. Fragment-relative paths mean
// a folder can be moved without editing what is inside it.
function prefix(folder, value) {
  const normalised = String(value).split("\\").join("/");
  return folder === "" ? normalised : `${folder}/${normalised}`;
}

// "file:<path>;function:<export>" -- only the path half is fragment-relative.
const HANDLER = /^file:([^;]+);function:(.+)$/;

function prefixHandler(folder, handler) {
  const match = HANDLER.exec(String(handler ?? "").trim());
  if (!match) return handler;
  return `file:${prefix(folder, match[1].trim())};function:${match[2]}`;
}

function prefixUrl(folder, value) {
  return OUTSIDE_URL.test(value) ? value : prefix(folder, value);
}

function rejectTopLevelKeys(entry, key, where) {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return;

  for (const nested of TOP_LEVEL_KEYS) {
    if (Object.hasOwn(entry, nested)) {
      throw new Error(`${where}: "${nested}" inside ${key} -- it is a top-level manifest key`);
    }
  }
}

// "file:<path>" gets its path relocated; any other value is inline text.
function prefixFileValue(folder, value) {
  if (!value.startsWith("file:")) return value;
  return `file:${prefix(folder, value.slice("file:".length).trim())}`;
}

function where(folder) {
  return folder === "" ? "manifest.json" : `${folder}/manifest.json`;
}

// Depth-first, readdirSync order, root first. Returns [{ folder, manifest }]
// where `folder` is the src-relative POSIX folder holding that manifest.json.
function collectFragments(srcDir, folder, out) {
  const manifestPath = path.join(srcDir, folder, "manifest.json");

  if (existsSync(manifestPath)) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch (error) {
      throw new Error(`${where(folder)}: invalid JSON -- ${error.message}`);
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`${where(folder)}: must contain a JSON object`);
    }
    out.push({ folder, manifest: parsed });
  }

  let entries;
  try {
    entries = readdirSync(path.join(srcDir, folder), { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || isSkipped(entry.name)) continue;
    collectFragments(srcDir, folder === "" ? entry.name : `${folder}/${entry.name}`, out);
  }
  return out;
}

// Rewrites one array entry's path-bearing fields into root-relative form.
function relocate(entry, folder, spec) {
  if (entry === null || typeof entry !== "object") return entry;

  const out = { ...entry };

  for (const field of spec.prependFields ?? []) {
    if (typeof out[field] === "string") out[field] = prefix(folder, out[field]);
  }
  for (const field of spec.urlFields ?? []) {
    if (typeof out[field] === "string") out[field] = prefixUrl(folder, out[field]);
  }
  for (const field of spec.urlListFields ?? []) {
    if (!Array.isArray(out[field])) continue;
    out[field] = out[field].map((value) => (typeof value === "string" ? prefixUrl(folder, value) : value));
  }
  for (const field of spec.handlerFields ?? []) {
    if (typeof out[field] === "string") {
      out[field] = prefixHandler(folder, out[field]);
    }
  }
  for (const field of spec.fileValueFields ?? []) {
    if (typeof out[field] === "string") out[field] = prefixFileValue(folder, out[field]);
  }
  for (const [field, keys] of Object.entries(spec.nestedPathFields ?? {})) {
    const nested = out[field];
    if (nested === null || typeof nested !== "object") continue;

    out[field] = { ...nested };
    for (const key of keys) {
      if (typeof nested[key] === "string") out[field][key] = prefix(folder, nested[key]);
    }
  }
  for (const [field, keys] of Object.entries(spec.fileFields ?? {})) {
    const nested = out[field];
    if (nested === null || typeof nested !== "object") continue;

    out[field] = { ...nested };
    for (const key of keys) {
      if (typeof nested[key] === "string") {
        out[field][key] = prefixFileValue(folder, nested[key]);
      }
    }
  }
  // Admin page paths nest: a child declares its path relative to its parent.
  // Joined top-down -- this entry's path is already full, so prepending it to
  // each child before recursing carries the whole chain down to any depth.
  if (spec.childKey && Array.isArray(out[spec.childKey])) {
    const parent = typeof out[spec.pathField] === "string" ? out[spec.pathField] : "";
    out[spec.childKey] = out[spec.childKey].map((child) => {
      const joined =
        parent !== "" && typeof child?.[spec.pathField] === "string"
          ? { ...child, [spec.pathField]: `${parent}/${child[spec.pathField]}` }
          : child;
      return relocate(joined, folder, spec);
    });
  }
  return out;
}

// Promotion flows one way -- a pageType yields groups, a group yields options --
// so one pass per key in declaration order settles it, and a hook never sees an
// entry it already emitted. Returns entries keyed by their destination, which
// is not always the key they were declared under.
function flatten(key, entries, where) {
  const out = { [key]: entries };

  for (const target of Object.keys(MANIFEST_KEYS)) {
    const hook = MANIFEST_KEYS[target].flatten;
    const pending = out[target];
    if (!hook || pending === undefined) continue;

    delete out[target];

    for (const entry of pending) {
      if (entry === null || typeof entry !== "object") {
        (out[target] ??= []).push(entry);
        continue;
      }
      for (const [emitted, produced] of Object.entries(hook(entry, where))) {
        if (produced.length > 0) (out[emitted] ??= []).push(...produced);
      }
    }
  }

  return out;
}

export function mergeManifests(srcDir) {
  const fragments = collectFragments(srcDir, "", []);

  if (fragments.length === 0 || fragments[0].folder !== "") {
    throw new Error(`No root manifest at ${path.join(srcDir, "manifest.json")}`);
  }

  const merged = {};
  // Provenance stays in memory: it sharpens error messages, and nothing is
  // added to the shipped JSON.
  const singletonSource = new Map();
  const arrayProvenance = new Map();

  for (const { folder, manifest } of fragments) {
    for (const [key, value] of Object.entries(manifest)) {
      const spec = MANIFEST_KEYS[key];

      if (!spec) {
        throw new Error(`${where(folder)}: unknown manifest key "${key}"`);
      }

      if (spec.class === "identity") {
        if (folder !== "") {
          throw new Error(
            `${where(folder)}: "${key}" describes the whole plugin and belongs in the root manifest`
          );
        }
        rejectTopLevelKeys(value, key, where(folder));
        merged[key] = value;
        continue;
      }

      if (spec.class === "singleton") {
        if (singletonSource.has(key)) {
          throw new Error(
            `"${key}" declared twice: ${where(singletonSource.get(key))} and ${where(folder)} -- it may appear once`
          );
        }
        singletonSource.set(key, folder);
        merged[key] =
          spec.isPath && typeof value === "string" ? prefix(folder, value) : value;
        continue;
      }

      if (!Array.isArray(value)) {
        throw new Error(`${where(folder)}: "${key}" must be an array`);
      }

      // Flattening first, so a promoted entry is relocated under the spec of
      // the key it lands in rather than the one it was written under.
      for (const [target, entries] of Object.entries(
        flatten(key, value, where(folder))
      )) {
        const targetSpec = MANIFEST_KEYS[target];
        for (const entry of entries) rejectTopLevelKeys(entry, target, where(folder));
        const relocated = entries.map((entry) =>
          relocate(entry, folder, targetSpec)
        );
        merged[target] = [...(merged[target] ?? []), ...relocated];

        const folders = arrayProvenance.get(target) ?? [];
        folders.push(...relocated.map(() => folder));
        arrayProvenance.set(target, folders);
      }
    }
  }

  declareTaxonomyCapabilities(merged, arrayProvenance);
  validate(merged, arrayProvenance);
  return merged;
}

// Runs on the merged result, so a duplicate is caught however it arose -- two
// fragments, or one fragment and the root.
function validate(merged, arrayProvenance) {
  // Before the duplicate scan below, which would otherwise report the collision
  // as one of the sixteen generated strings rather than as the two types.
  validateCapabilityTypes(merged, arrayProvenance);

  for (const [key, spec] of Object.entries(MANIFEST_KEYS)) {
    if (spec.class !== "array" || !Array.isArray(merged[key])) continue;

    const folders = arrayProvenance.get(key) ?? [];

    if (spec.unique) {
      const seen = new Map();
      merged[key].forEach((entry, index) => {
        const value = entry?.[spec.unique];
        if (typeof value !== "string" || value === "") {
          throw new Error(`${where(folders[index])}: ${key}[].${spec.unique} is required`);
        }
        if (seen.has(value)) {
          throw new Error(
            `${key}: duplicate ${spec.unique} "${value}" -- ${where(seen.get(value))} and ${where(folders[index])}`
          );
        }
        seen.set(value, folders[index]);
      });
    }

  }

  validateAdminPaths(merged, arrayProvenance);
  validateRoleGrants(merged, arrayProvenance);
}

// Both admin keys address one URL space -- /cpanel/<plugin>/<path> -- so a
// path declared twice is a collision however it was authored.
function validateAdminPaths(merged, arrayProvenance) {
  const seen = new Map();

  for (const key of ["adminMenuPages", "adminMenuSubPages"]) {
    const entries = merged[key];
    if (!Array.isArray(entries)) continue;
    const folders = arrayProvenance.get(key) ?? [];

    entries.forEach((entry, index) => {
      const value = entry?.path;
      const folder = folders[index];
      if (typeof value !== "string" || value === "") {
        throw new Error(`${where(folder)}: ${key}[].path is required`);
      }
      if (seen.has(value)) {
        throw new Error(
          `admin pages: duplicate path "${value}" -- ${where(seen.get(value))} and ${where(folder)}`
        );
      }
      seen.set(value, folder);
    });
  }

  const keys = new Map();
  for (const [index, page] of (merged.adminMenuPages ?? []).entries()) {
    const key = page?.adminMenuKey;
    if (key === undefined) continue;
    const folder = (arrayProvenance.get("adminMenuPages") ?? [])[index];
    if (keys.has(key)) {
      throw new Error(
        `adminMenuPages: duplicate adminMenuKey "${key}" -- ${where(keys.get(key))} and ${where(folder)}`
      );
    }
    keys.set(key, folder);
  }
}

// Two types sharing a capabilityType share one permission set, which a grant to
// either silently widens. Checked here rather than left to the duplicate-name
// scan on `capabilities`, so the message names the types rather than one of the
// sixteen strings they collided on.
function validateCapabilityTypes(merged, arrayProvenance) {
  const folders = arrayProvenance.get("pageTypes") ?? [];
  const seen = new Map();

  (merged.pageTypes ?? []).forEach((entry, index) => {
    const declared = entry?.capabilityType;
    if (declared === undefined) return;

    if (declared === DEFAULT_CAPABILITY_TYPE) {
      throw new Error(
        `${where(folders[index])}: pageTypes[] "${entry.name}" may not declare capabilityType "${DEFAULT_CAPABILITY_TYPE}" -- that is the core set a type inherits by declaring none`
      );
    }

    if (seen.has(declared)) {
      throw new Error(
        `pageTypes: duplicate capabilityType "${declared}" -- "${seen.get(declared)}" and "${entry.name}" would share one set of capabilities`
      );
    }
    seen.set(declared, entry.name);
  });
}

// A grant naming a capability nothing declares lands in the registry and is
// never checked against anything. A typo is otherwise silent until someone
// wonders why a role does nothing.
function validateRoleGrants(merged, arrayProvenance) {
  const folders = arrayProvenance.get("roles") ?? [];
  const declared = new Set((merged.capabilities ?? []).map((entry) => entry?.name));

  (merged.roles ?? []).forEach((entry, index) => {
    for (const granted of entry?.capabilities ?? []) {
      if (declared.has(granted) || CORE_CAPABILITIES.has(granted)) continue;

      throw new Error(
        `${where(folders[index])}: roles[] "${entry.name}" grants "${granted}", which no capability in this manifest declares`
      );
    }
  });
}
