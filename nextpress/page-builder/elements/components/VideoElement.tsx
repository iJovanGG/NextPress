import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import { youtubeEmbedUrl, youtubeId } from "../video";

interface VideoProps {
  settings: Record<string, unknown>;
  documentContext?: DocumentContext;
}

function Placeholder({ text, documentContext }: { text: string; documentContext?: DocumentContext }) {
  if (documentContext !== "builder") return null;
  return (
    <div className="flex aspect-video items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
      {text}
    </div>
  );
}

function titleOf(settings: Record<string, unknown>): string {
  return typeof settings.title === "string" && settings.title !== "" ? settings.title : "Video";
}

function YoutubeVideo({ settings, documentContext }: VideoProps) {
  const id = youtubeId(settings.url);
  if (!id) return <Placeholder text="Add a YouTube link" documentContext={documentContext} />;

  const src = youtubeEmbedUrl(id, { autoplay: settings.autoplay === true, loop: settings.loop === true });

  return (
    <div className="aspect-video w-full">
      <iframe
        src={src}
        title={titleOf(settings)}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="size-full border-0"
      />
    </div>
  );
}

function MediaVideo({ settings, documentContext }: VideoProps) {
  const file = settings.video as PublicPickedMedia | undefined;
  if (!file) return <Placeholder text="Choose a video" documentContext={documentContext} />;

  const autoplay = settings.autoplay === true;
  const label = typeof settings.title === "string" && settings.title !== "" ? settings.title : undefined;

  return (
    <video
      src={new NextpressMedia(file).url("full")}
      aria-label={label}
      controls
      playsInline
      preload="metadata"
      autoPlay={autoplay}
      muted={autoplay}
      loop={settings.loop === true}
      className="block h-auto w-full"
    />
  );
}

export default function VideoElement({
  settings = {},
  documentContext,
}: {
  settings?: Record<string, unknown>;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  if (settings.source === "media") return <MediaVideo settings={settings} documentContext={documentContext} />;
  return <YoutubeVideo settings={settings} documentContext={documentContext} />;
}
