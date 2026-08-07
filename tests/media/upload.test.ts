import { describe, expect, test, vi } from "vitest";
import { uploadFile } from "NextPress/cpanel-components/media/upload";

function fileOf(type: string, name: string, megabytes: number): File {
  return new File([new Uint8Array(megabytes * 1024 * 1024)], name, { type });
}

// A canvas cannot write these types, so shrinking one would send a different image.
describe("an image over its cap that a canvas cannot shrink is refused", () => {
  test.each([
    ["a gif", "image/gif", "big.gif"],
    ["an avif", "image/avif", "big.avif"],
  ])("%s", async (_name, type, filename) => {
    const requestUpload = vi.fn();

    await expect(uploadFile(fileOf(type, filename, 6), requestUpload, vi.fn())).rejects.toThrow(
      `${filename} is larger than 5MB.`
    );
    expect(requestUpload).not.toHaveBeenCalled();
  });
});
