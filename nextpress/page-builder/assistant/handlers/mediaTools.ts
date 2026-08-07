import type { PickedMedia } from "NextPress/media/pickedMedia";
import { generateImage as generateOnServer } from "NextPress/page-builder/assistantActions";
import { uploadImage } from "../imageUpload";
import { alone, fail, type Outcome, type ToolArgs, type ToolContext } from "./toolContext";

export async function pickMediaTool(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  const picked = await context.pickFiles(args.multiple === true);
  if (!picked) return alone("The user closed the picker.");
  return alone(
    picked.map((file) => ({ media: context.mediaAliases.of(file.mediaId), type: file.mimeType, alt: file.alt ?? "" }))
  );
}

export async function generateImageTool(context: ToolContext, args: ToolArgs): Promise<Outcome> {
  if (typeof args.prompt !== "string" || !args.prompt.trim()) return fail("prompt must be a description of the picture.");
  if (typeof args.alt !== "string") return fail("alt must be the alt text of the image.");
  const { prompt, alt } = args;
  const size = typeof args.size === "string" ? args.size : undefined;

  return context.reviewImage(() => generateOnServer(context.page, prompt, size), {
    onFailed: fail,
    onStop: () => fail("The author stopped the assistant."),
    onDiscard: (reason) => alone(`The user rejected the image.${reason ? ` Reason: ${reason}` : ""}`),
    onUse: (image) => upload(context, image, alt),
  });
}

async function upload(context: ToolContext, image: string, alt: string): Promise<Outcome> {
  let uploaded: PickedMedia;
  try {
    uploaded = await uploadImage(image, alt);
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : "The upload failed.");
  }
  return {
    ok: true,
    lines: [{ text: "Added a generated image to the media library" }],
    result: { media: context.mediaAliases.of(uploaded.mediaId) },
  };
}
