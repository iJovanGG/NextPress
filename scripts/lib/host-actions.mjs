// A server action file of the host. An addon bundle cannot hold it: it imports the database.
// The import becomes functions that call the host's own actions, which publishHostModules sets on a global.
// Keep in step with the exports of these files and with publishHostModules.
const HOST_ACTIONS = {
  "NextPress/media/actions": ["fetchMedia", "pickMedia", "pickManyMedia", "requestUpload"],
  "NextPress/theme-variables/pickerColorsAction": ["getPickerColors"],
  "NextPress/icons/iconPreviewAction": ["getIconPreview"],
  "NextPress/icons/iconListAction": ["getIconList"],
};

export function isHostActionFile(specifier) {
  return Object.hasOwn(HOST_ACTIONS, specifier);
}

// The module that stands in for a host action file, in an addon bundle and in an addon test.
export function hostActionsSource(specifier) {
  return HOST_ACTIONS[specifier]
    .map((name) => `export function ${name}() { return globalThis.__NEXTPRESS_HOST_ACTIONS__.${name}.apply(this, arguments); }`)
    .join("\n");
}

export function hostActions() {
  return {
    name: "host-actions",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^NextPress\/(media\/actions|theme-variables\/pickerColorsAction|icons\/(iconPreviewAction|iconListAction))$/ }, (args) => ({
        path: args.path,
        namespace: "host-actions",
      }));

      pluginBuild.onLoad({ filter: /.*/, namespace: "host-actions" }, (args) => ({
        contents: hostActionsSource(args.path),
        loader: "js",
      }));
    },
  };
}
