import { publicUrl } from "NextPress/media/config";
import type { ComposedPage } from "NextPress/templates/composePage";

// Its own precedence group, so it loads after the addon stylesheets and before
// the page stylesheet.
export default function LayoutStylesheet({ stylesheet }: { stylesheet: ComposedPage["layoutStylesheet"] }) {
  if (!stylesheet) return null;
  if ("path" in stylesheet) {
    return <link rel="stylesheet" href={publicUrl(stylesheet.path)} precedence="nextpress-template" />;
  }
  return (
    <style href="nextpress-layout" precedence="nextpress-template">
      {stylesheet.content}
    </style>
  );
}
