---
status: accepted
---

# The canvas is a div for now

The canvas of the page builder is a `div` in the cpanel document, not an `iframe`. The correct form is an `iframe`, but that change takes too much time now. It is a future change.

## Consequences

- A `@media` rule reads the width of the window, not the width of the canvas. The canvas therefore changes stylesheets to use `@container` rules and `@scope`, so that they read the canvas width.
- Each stylesheet in the canvas must be scoped to the canvas. If it is not, its rules reach the cpanel outside the canvas.
- The canvas and the panels share one document and one React tree. Drag and drop, the context menu, undo and the color picker use this. An `iframe` canvas must change these parts.
