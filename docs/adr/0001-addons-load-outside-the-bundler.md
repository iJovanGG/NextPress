# Addons load outside the bundler

An admin installs an addon from a zip file while the site runs, so Turbopack never compiles addon code. Each plugin is compiled with esbuild and loaded with a plain `import()`. To make one React tree, core publishes its own module instances (React, react-dom, `next/link` and others) on `globalThis`, and the plugin compile rewrites those imports to the globals.

## Consequences

- A second copy of React has its own dispatcher, and its hooks read no state. A plugin must therefore never bundle React or the other published modules. The list in `nextpress/bootstraps/publishHostModules.ts` and the `bootstrapped` map in `scripts/compile-plugin.mjs` must stay the same.
- esbuild removes `"use client"`, so a plugin cannot make a client boundary itself. Core makes the boundary and lends it through `ClientSlot` (see `nextpress/addon-runtime/slot/README.md`).
