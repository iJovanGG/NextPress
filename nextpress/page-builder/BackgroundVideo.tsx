import type { CanvasNode } from "NextPress/documents/tree";
import { backgroundVideoOf } from "NextPress/page-builder/element-settings/pageCss";

// The background video of a box. Browsers start a video by themselves only when
// it is muted and, on a phone, inline. Styled in nextpress/styles/background-video.css.
export default function BackgroundVideo({ src, poster }: { src: string; poster?: string }) {
  return (
    <video
      className="np-bg-video"
      src={src}
      poster={poster}
      autoPlay
      muted
      loop
      playsInline
      aria-hidden
    />
  );
}

// The video of a node, or nothing when the node has none.
export function backgroundVideoElement(node: Pick<CanvasNode, "settings">) {
  const video = backgroundVideoOf(node);
  return video && <BackgroundVideo {...video} />;
}
