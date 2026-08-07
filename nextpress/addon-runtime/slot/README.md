# ClientSlot

How a compiled plugin's server bundle renders a client child that hydrates.

A client boundary only exists where the bundler compiling the app sees
`"use client"` at a module edge. A plugin bundle is built by esbuild, which
strips the directive, and is loaded by a raw `import()` Turbopack never
compiles -- so a plugin can never create a boundary for itself. The host makes
one and publishes it on a global instead.

The three files live in three different React module graphs, which is why they
cannot be merged:

| File | Graph | Role |
| --- | --- | --- |
| `slotBootstrap.ts` | RSC (react-server) | Publishes `__NEXTPRESS_CLIENT_SLOT__`, `__REACT_SERVER__` and `__NEXTPRESS_CLIENT_BUNDLE__`. Importing `ClientSlot` here yields React's client *reference* -- the value carrying the boundary. |
| `clientSlotRef.ts` | plugin bundle | The shim a plugin imports as `ClientSlot`. The compiled stub passes its child's file, resolved against `import.meta.url`; the shim maps it to the bundle URL through the host and calls `createElement`, because a plugin bundle resolves neither the reference nor the react-server build. |
| `ClientSlot.tsx` | SSR | The boundary itself. Looks the child up by its bundle URL, emits its `<script>`, and renders it. |

Two rules that are easy to break:

- `ClientSlot.tsx` must stay a real module edge. `build-exports.mjs` keeps it
  external in the root barrel; bundling it inlines the file and strips the
  directive.
- The SSR registry is checked before suspending. Suspending on the server would
  block the render on a promise only the browser can settle.
