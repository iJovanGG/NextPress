# Style values become a page stylesheet

The style field values of a page are not in its content. They are in a separate column, `style_settings`, and each save makes a CSS file for the page from them. A node gets a class (`np-<uuid>`), and the rules of the page stylesheet target that class.

At first the values were inline `style` on each node. That form did not reach the public page, it could not be cached apart from the HTML, and it cannot express viewport rules or a hover state. The values in the content also made the content large, and the public render does not need them.

## Consequences

- The public render never reads `style_settings`. Only the save and the page builder read it.
- An element does not get the style field values as props. An element changes its look through CSS variables or a CSS target.
