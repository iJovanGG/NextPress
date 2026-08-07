import type { HeadLocation } from "NextPress/head/headEntries";
import type { NextpressStylesheet } from "NextPress/head/stylesheetRegistry";
import type { MetaType, NextpressMetaTag } from "NextPress/head/metaTagRegistry";

const PRECEDENCE = "nextpress-registry";

// React orders precedence groups by first sight and puts a later link at the
// end of its group. Rendered first in the root layout, this keeps the registry
// group before the element stylesheets on every page, after any navigation.
export function RegistryPrecedenceAnchor() {
  return (
    <style href="nextpress-registry-anchor" precedence={PRECEDENCE}>
      {"/* nextpress registry stylesheets follow */"}
    </style>
  );
}

// React moves these into <head> and never removes them, so a link stays after a
// client navigation to another area; RegistryStylesheetScope turns it off there.
export function StylesheetLinks({
  stylesheets,
  location,
}: {
  stylesheets: NextpressStylesheet[];
  location: HeadLocation;
}) {
  return stylesheets.map((stylesheet) => (
    <link
      key={stylesheet.name}
      {...stylesheet.props}
      rel="stylesheet"
      href={stylesheet.url}
      precedence={PRECEDENCE}
      data-nextpress-stylesheet={stylesheet.name}
      data-nextpress-location={location}
    />
  ));
}

// The React prop for each metaType.
const META_PROP: Record<MetaType, string> = {
  name: "name",
  property: "property",
  "http-equiv": "httpEquiv",
};

export function MetaTags({ tags }: { tags: NextpressMetaTag[] }) {
  return tags.map((tag) => (
    <meta
      key={`${tag.metaType}:${tag.metaKey}`}
      {...{ [META_PROP[tag.metaType]]: tag.metaKey }}
      content={tag.metaValue}
    />
  ));
}
