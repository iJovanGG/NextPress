import { stubExports } from "./stub-exports.mjs";

// Keep in step with publishHostModules in nextpress/bootstraps/publishHostModules.ts.
// The stub of each package exports the names of the installed package (see stub-exports.mjs).
// `defaultIsGlobal`: true when the global IS the default export (a component),
// false when the global is a namespace object with its own members.
const bootstrapped = {
  // A library reads members from the default import (`React.createElement`), so the default is the namespace.
  react: { global: "__REACT__", defaultIsGlobal: false, defaultIsNamespace: true },
  "react/jsx-runtime": { global: "__REACT_JSX_RUNTIME__", defaultIsGlobal: false },
  // useFormStatus reads the form its caller renders inside, so it must come
  // from the host's instance: a bundled copy sees no form and reports idle.
  "react-dom": { global: "__REACT_DOM__", defaultIsGlobal: false },
  // Hooks, so they must come from the host's router instance -- a bundled copy
  // would read a different context and return null.
  "next/navigation": { global: "__NEXT_NAVIGATION__", defaultIsGlobal: false },
  "next/link": { global: "__NEXT_LINK__", defaultIsGlobal: true },
  // Loads a control late. The addon build cannot split chunks, so the target stays in the bundle.
  "next/dynamic": { global: "__NEXT_DYNAMIC__", defaultIsGlobal: true },
  "next/image": { global: "__NEXT_IMAGE__", defaultIsGlobal: true },
  "next/script": { global: "__NEXT_SCRIPT__", defaultIsGlobal: true },
  "next/form": { global: "__NEXT_FORM__", defaultIsGlobal: true },
};

// Rewrites each of `specifiers` to the host global that publishHostModules sets.
export function bootstrappedGlobals(specifiers = Object.keys(bootstrapped)) {
  return {
    name: "bootstrapped-globals",
    setup(pluginBuild) {
      for (const specifier of specifiers) {
        pluginBuild.onResolve({ filter: new RegExp(`^${specifier.replace(/\//g, "\\/")}$`) }, (args) => ({
          path: args.path,
          namespace: "bootstrapped-global",
        }));
      }

      // Emit real ESM with getter-backed exports. Live bindings mean the global
      // is read at *use* time, not at module-eval time -- so a plugin script that
      // executes before the bootstraps have run still works. (A CJS
      // `module.exports = globalThis.X` would snapshot `undefined`, and esbuild's
      // __toESM interop would flatten a Proxy into a plain object.)
      pluginBuild.onLoad({ filter: /.*/, namespace: "bootstrapped-global" }, (args) => {
        const { global: globalName, defaultIsGlobal, defaultIsNamespace } = bootstrapped[args.path];

        const resolver = `
        function __resolve() {
          var value = globalThis.${globalName};
          if (value === undefined) {
            throw new Error("NextPress: globalThis.${globalName} is not bootstrapped yet");
          }
          return value;
        }
      `;

        // Everything is exported as a forwarding *function*, never a value:
        // esbuild hoists `var x = ns.x` at module scope, which would snapshot
        // before the bootstraps run. A function defers the global read until
        // it is called -- and for components (Link, Fragment, ...) React only
        // calls the reference at render time, which is late enough.
        const defaultBody = defaultIsGlobal
          ? `var __t = __resolve();`
          : `var __t = __resolve(); __t = __t.default === undefined ? __t : __t.default;`;

        // A component that is the default export has no named exports.
        const namedExports = defaultIsGlobal ? "" : stubExports(args.path).join("\n          ");

        // The members are read when they are used, so the global need not exist when the bundle loads.
        const defaultExport = defaultIsNamespace
          ? `export default new Proxy({}, { get(_target, key) { return __resolve()[key]; } });`
          : `export default function __default() {
            ${defaultBody}
            return __t.apply(this, arguments);
          }`;

        return {
          contents: `
          ${resolver}
          ${defaultExport}
          ${namedExports}
        `,
          loader: "js",
        };
      });
    },
  };
}

// Host "use client" components. Keep in step with bootstrapClientSlot in nextpress/addon-runtime/slot/slotBootstrap.ts.
const HOST_CLIENT_COMPONENTS = ["next/link", "next/image", "next/form", "next/script"];

// For serverOnly builds, which render in the RSC graph: the real component would run there and its
// hooks fail. The wrapper renders the host's client reference with the RSC React instead.
export function hostClientReferences() {
  return {
    name: "host-client-references",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: new RegExp(`^(${HOST_CLIENT_COMPONENTS.join("|")})$`) }, (args) => ({
        path: args.path,
        namespace: "host-client-reference",
      }));

      pluginBuild.onLoad({ filter: /.*/, namespace: "host-client-reference" }, (args) => ({
        contents: `
          export default function __hostClientReference(props) {
            var reference = globalThis.__NEXTPRESS_HOST_CLIENT_REFS__?.[${JSON.stringify(args.path)}];
            var react = globalThis.__REACT_SERVER__;
            if (!reference || !react) {
              throw new Error("NextPress: ${args.path} is not bootstrapped -- call bootstrapClientSlot() before rendering a plugin server element");
            }
            return react.createElement(reference, props);
          }
        `,
        loader: "js",
      }));
    },
  };
}
