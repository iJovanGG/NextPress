// React hoists a stylesheet with a precedence into <head>, adds it once per
// href, and holds the reveal until it loads. One precedence keeps all addon CSS
// in one group.
export default function AddonStylesheet({ href }: { href: string }) {
  return <link rel="stylesheet" href={href} precedence="nextpress-addon" />;
}

const REQUIRED_PRECEDENCE = "nextpress-required";

// A shared stylesheet that elements require. Its group comes before the addon
// group, so an element stylesheet can override it.
export function RequiredStylesheetLink({ href }: { href: string }) {
  return <link rel="stylesheet" href={href} precedence={REQUIRED_PRECEDENCE} />;
}

// React orders precedence groups by first sight. Rendered early in the root
// layout, this keeps the required group before the addon group after any navigation.
export function RequiredPrecedenceAnchor() {
  return (
    <style href="nextpress-required-anchor" precedence={REQUIRED_PRECEDENCE}>
      {"/* nextpress required stylesheets follow */"}
    </style>
  );
}
