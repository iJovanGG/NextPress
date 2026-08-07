// Structural: the spacer box is the flex item itself, so the page CSS can set its flex grow.
export default function SpacerElement({
  className,
  attributes,
}: {
  className?: string;
  // The author's CSS ID and custom attributes.
  attributes?: Record<string, string | true>;
  [prop: string]: unknown;
}) {
  return <div {...attributes} className={className} />;
}
