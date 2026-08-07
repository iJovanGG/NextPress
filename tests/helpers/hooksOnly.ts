// Keeps only the np-* classes of rendered markup. The utilities of the core elements have tests
// of their own, so the other tests read the hook classes.
export function hooksOnly(markup: string): string {
  return markup
    .replace(/ class="([^"]*)"/g, (_, classes: string) => {
      const hooks = classes.split(" ").filter((name) => name.startsWith("np-"));
      return hooks.length > 0 ? ` class="${hooks.join(" ")}"` : "";
    })
    .replace(/<(\w+) >/g, "<$1>");
}
