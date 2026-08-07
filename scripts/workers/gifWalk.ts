// Counts the frames of a GIF by skipping each block by its length bytes. The image data is never
// decoded, because decoding a decompression bomb is the attack.

export interface GifInfo {
  width: number;
  height: number;
  frames: number;
}

const EXTENSION = 0x21;
const IMAGE = 0x2c;
const TRAILER = 0x3b;

// Bytes before the first block: the header, then the screen descriptor.
const HEADER_BYTES = 13;

function hasGifHeader(bytes: Uint8Array): boolean {
  const header = String.fromCharCode(...bytes.subarray(0, 6));
  return header === "GIF87a" || header === "GIF89a";
}

function colorTableBytes(packed: number): number {
  return packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0;
}

// The offset after the sub-blocks that start here, or -1 when the file ends first.
function endOfSubBlocks(view: DataView, start: number): number {
  let at = start;

  while (at < view.byteLength) {
    const size = view.getUint8(at);
    if (size === 0) return at + 1;
    at += 1 + size;
  }

  return -1;
}

export function walkGif(bytes: Uint8Array): GifInfo | null {
  if (bytes.length < HEADER_BYTES || !hasGifHeader(bytes)) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(6, true);
  const height = view.getUint16(8, true);

  let at = HEADER_BYTES + colorTableBytes(view.getUint8(10));
  let frames = 0;

  while (at >= 0 && at < bytes.length) {
    const block = view.getUint8(at);

    if (block === TRAILER) {
      const empty = frames === 0 || width === 0 || height === 0;
      return empty ? null : { width, height, frames };
    }

    if (block === EXTENSION) {
      at = endOfSubBlocks(view, at + 2);
    } else if (block === IMAGE && at + 10 <= bytes.length) {
      // After the descriptor and its colour table comes one byte of LZW code size.
      at = endOfSubBlocks(view, at + 11 + colorTableBytes(view.getUint8(at + 9)));
      frames++;
    } else {
      return null;
    }
  }

  return null;
}
