import { uploadFile } from "NextPress/cpanel-components/media/upload";
import { pickMedia, requestUpload } from "NextPress/media/actions";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import { UPLOAD_EXPIRY_SECONDS } from "NextPress/media/uploadFlags";

function fileOf(base64: string): File {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const type = bytes[0] === 0xff ? "image/jpeg" : bytes[0] === 0x52 ? "image/webp" : "image/png";
  return new File([bytes], `generated.${type.slice(6)}`, { type });
}

// Resolves with the media id when the workers have verified the upload, the same way the media library learns it.
function untilVerified(uploadId: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const stream = new EventSource(`/api/media/events?ids=${uploadId}`);
    const stop = () => {
      clearTimeout(timer);
      stream.close();
    };
    const fail = (message: string) => {
      stop();
      reject(new Error(message));
    };
    const succeed = (mediaId: number) => {
      stop();
      resolve(mediaId);
    };
    const timer = setTimeout(() => fail("The upload is still processing."), UPLOAD_EXPIRY_SECONDS * 1000);
    stream.addEventListener("ready", (event) => {
      const data = JSON.parse((event as MessageEvent<string>).data) as { item: { id: number } };
      succeed(data.item.id);
    });
    stream.addEventListener("failed", () => fail("The upload was rejected."));
  });
}

// The normal media upload, with the alt text stored on the new media record. Throws with a message for the model.
export async function uploadImage(base64: string, alt: string): Promise<PickedMedia> {
  let uploadId: string | undefined;
  await uploadFile(
    fileOf(base64),
    (input) => requestUpload({ ...input, alt }),
    (_phase, id) => {
      uploadId = id ?? uploadId;
    }
  );
  if (uploadId === undefined) throw new Error("The upload did not start.");

  const mediaId = await untilVerified(uploadId);
  const picked = await pickMedia(mediaId);
  if (!picked) throw new Error("The uploaded image is not available.");
  return picked;
}
