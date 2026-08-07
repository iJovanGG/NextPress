import type { ContentField, SettingCondition } from "NextPress/page-builder/element-settings/settingsTypes";
import { allowedTypeList } from "NextPress/media/uploadPolicy";

const VIDEO_TYPES = allowedTypeList().filter((type) => type.startsWith("video/"));

// A saved element has no source until the author sets one, and that is YouTube.
const IS_YOUTUBE: SettingCondition = { terms: [{ name: "source", operator: "!=", value: "media" }] };
const IS_MEDIA: SettingCondition = { terms: [{ name: "source", operator: "==", value: "media" }] };

export const videoSettings: ContentField[] = [
  {
    key: "source",
    type: "select",
    label: "Source",
    default: "youtube",
    options: [
      { value: "youtube", label: "YouTube" },
      { value: "media", label: "Media library" },
    ],
  },
  {
    key: "url",
    type: "text",
    label: "YouTube Link",
    placeholder: "https://www.youtube.com/watch?v=",
    maxLength: 2048,
    condition: IS_YOUTUBE,
  },
  { key: "video", type: "filepicker", label: "Video", mediaTypes: VIDEO_TYPES, condition: IS_MEDIA },
  { key: "title", type: "text", label: "Title", description: "Read by screen readers.", maxLength: 200 },
  { key: "autoplay", type: "boolean", label: "Autoplay", default: false, description: "The video starts muted." },
  { key: "loop", type: "boolean", label: "Loop", default: false },
];

const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"];
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function candidateId(url: URL): string | undefined {
  if (url.hostname === "youtu.be") return url.pathname.slice(1);
  if (!YOUTUBE_HOSTS.includes(url.hostname)) return undefined;
  if (url.pathname === "/watch") return url.searchParams.get("v") ?? undefined;

  const [, kind, id] = url.pathname.split("/");
  return kind === "embed" || kind === "shorts" || kind === "live" ? id : undefined;
}

// The id of a YouTube video link, or undefined for anything else.
export function youtubeId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  try {
    const id = candidateId(new URL(raw.trim()));
    return id !== undefined && VIDEO_ID.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

// The no-cookie host keeps YouTube from setting cookies before the visitor plays the video.
export function youtubeEmbedUrl(id: string, options: { autoplay: boolean; loop: boolean }): string {
  const params = new URLSearchParams();
  if (options.autoplay) {
    params.set("autoplay", "1");
    params.set("mute", "1");
  }
  // A looping embed needs its own id as a one-video playlist.
  if (options.loop) {
    params.set("loop", "1");
    params.set("playlist", id);
  }
  const query = params.toString();
  return `https://www.youtube-nocookie.com/embed/${id}${query ? `?${query}` : ""}`;
}
