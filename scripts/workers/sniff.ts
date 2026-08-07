// Reads the real format, and for an image its dimensions, out of the first bytes of a file.
// It works on a DataView because a Worker has no Buffer.
//
// Deliberately parses rather than decodes: a decompression bomb is caught by
// reading two integers, where decoding it is the attack.

export interface SniffResult {
  mimeType: string;
  width?: number;
  height?: number;
}

// Enough for a JPEG carrying an EXIF block before its frame header; every
// other format needs well under 64.
export const SNIFF_BYTES = 4096;

// The Buffer methods the original uses, over a DataView. Bounds are checked by
// each sniffer before it reads, exactly as the original does.
function ascii(view: DataView, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(view.getUint8(i));
  }
  return out;
}

export function sniffImage(bytes: Uint8Array): SniffResult | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return (
    sniffPng(view) ??
    sniffGif(view) ??
    sniffWebp(view) ??
    sniffIsoBmff(view) ??
    sniffJpeg(view)
  );
}

function sniffPng(view: DataView): SniffResult | null {
  if (view.byteLength < 24) return null;
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) {
    return null;
  }

  // IHDR is always the first chunk, so width and height sit at fixed offsets.
  return {
    mimeType: "image/png",
    width: view.getUint32(16),
    height: view.getUint32(20),
  };
}

function sniffGif(view: DataView): SniffResult | null {
  if (view.byteLength < 10 || ascii(view, 0, 3) !== "GIF") return null;

  return {
    mimeType: "image/gif",
    width: view.getUint16(6, true),
    height: view.getUint16(8, true),
  };
}

// RIFF....WEBP, then a chunk tag naming one of three encodings that each store
// their dimensions differently.
function sniffWebp(view: DataView): SniffResult | null {
  if (view.byteLength < 30) return null;
  if (ascii(view, 0, 4) !== "RIFF") return null;
  if (ascii(view, 8, 12) !== "WEBP") return null;

  const chunk = ascii(view, 12, 16);

  if (chunk === "VP8 ") {
    // 14 bits each, the top two being the scale.
    return {
      mimeType: "image/webp",
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    };
  }

  if (chunk === "VP8L") {
    // Packed: 14 bits width then 14 bits height, both stored minus one.
    const bits = view.getUint32(21, true);
    return {
      mimeType: "image/webp",
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  if (chunk === "VP8X") {
    const width =
      view.getUint8(24) | (view.getUint8(25) << 8) | (view.getUint8(26) << 16);
    const height =
      view.getUint8(27) | (view.getUint8(28) << 8) | (view.getUint8(29) << 16);
    return { mimeType: "image/webp", width: width + 1, height: height + 1 };
  }

  return { mimeType: "image/webp" };
}

// AVIF dimensions live in nested meta boxes; the brand alone is enough to know
// the format, and the dimension cap is applied to what the client claimed.
function sniffIsoBmff(view: DataView): SniffResult | null {
  if (view.byteLength < 12 || ascii(view, 4, 8) !== "ftyp") return null;

  const brand = ascii(view, 8, 12);
  if (brand === "avif" || brand === "avis") return { mimeType: "image/avif" };

  return null;
}

// Brands that name an image in an ISO BMFF file: the same box layout as an mp4.
const IMAGE_BRANDS = ["avif", "avis", "heic", "heix", "mif1", "msf1"];

// The container only: the size, length and codec sit in boxes that a short read
// does not reach, and a file with the right header can still be a bad video.
export function sniffVideo(bytes: Uint8Array): SniffResult | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  return sniffMp4(view) ?? sniffWebm(view);
}

function sniffMp4(view: DataView): SniffResult | null {
  if (view.byteLength < 12 || ascii(view, 4, 8) !== "ftyp") return null;
  if (IMAGE_BRANDS.includes(ascii(view, 8, 12))) return null;

  return { mimeType: "video/mp4" };
}

// The EBML magic, then a header that names the document type: webm or matroska.
function sniffWebm(view: DataView): SniffResult | null {
  if (view.byteLength < 4 || view.getUint32(0) !== 0x1a45dfa3) return null;
  if (!ascii(view, 0, view.byteLength).includes("webm")) return null;

  return { mimeType: "video/webm" };
}

// SOFn markers carry the frame size, but their position varies with how much
// metadata precedes them, so the marker chain has to be walked.
function sniffJpeg(view: DataView): SniffResult | null {
  if (view.byteLength < 4 || view.getUint8(0) !== 0xff || view.getUint8(1) !== 0xd8) {
    return null;
  }

  let i = 2;

  while (i + 9 < view.byteLength) {
    if (view.getUint8(i) !== 0xff) {
      i++;
      continue;
    }

    const marker = view.getUint8(i + 1);

    // Standalone markers carry no length field to skip past.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }

    // SOF0-SOF15, minus DHT/JPG/DAC which share the 0xC_ range.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return {
        mimeType: "image/jpeg",
        height: view.getUint16(i + 5),
        width: view.getUint16(i + 7),
      };
    }

    i += 2 + view.getUint16(i + 2);
  }

  return { mimeType: "image/jpeg" };
}
