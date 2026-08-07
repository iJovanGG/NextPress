import yauzl from "yauzl";

// Reads the central directory of a zip and the root manifest.json. Nothing else
// is extracted, so a zip bomb costs nothing here.

export interface ZipEntry {
  path: string;
  uncompressedSize: number;
  isSymlink: boolean;
}

export interface ZipContents {
  entries: ZipEntry[];
  // The text of manifest.json at the zip root; undefined when there is none.
  manifestText: string | undefined;
}

export class ZipLimitError extends Error {}

// A manifest is small. A larger one is not a manifest.
const MAX_MANIFEST_BYTES = 1024 * 1024;

const UNIX_HOST = 3;
const SYMLINK_MODE = 0o120000;
const FILE_TYPE_MASK = 0o170000;

function isSymlink(entry: yauzl.Entry): boolean {
  const unix = entry.versionMadeBy >> 8 === UNIX_HOST;
  return unix && ((entry.externalFileAttributes >>> 16) & FILE_TYPE_MASK) === SYMLINK_MODE;
}

export function openZip(filePath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    // Names stay raw: yauzl would throw its own text on an unsafe path, and the
    // upload rejects those with its own reason.
    yauzl.open(
      filePath,
      { lazyEntries: true, autoClose: false, decodeStrings: false },
      (error, zipFile) => (error ? reject(error) : resolve(zipFile))
    );
  });
}

function readStreamText(zipFile: yauzl.ZipFile, entry: yauzl.Entry): Promise<string> {
  return new Promise((resolve, reject) => {
    zipFile.openReadStream(entry, (error, stream) => {
      if (error) return reject(error);

      const chunks: Buffer[] = [];
      let size = 0;
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_MANIFEST_BYTES) {
          stream.destroy();
          reject(new ZipLimitError("manifest.json is larger than 1 MB"));
          return;
        }
        chunks.push(chunk);
      });
      stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      stream.on("error", reject);
    });
  });
}

// Stops at maxEntries: a zip with more is refused before its directory is read.
export async function readZip(filePath: string, maxEntries: number): Promise<ZipContents> {
  const zipFile = await openZip(filePath);

  try {
    if (zipFile.entryCount > maxEntries) {
      throw new ZipLimitError(`The zip has more than ${maxEntries} entries`);
    }

    const entries: ZipEntry[] = [];
    let manifestEntry: yauzl.Entry | undefined;

    await new Promise<void>((resolve, reject) => {
      zipFile.on("entry", (entry: yauzl.Entry) => {
        const entryPath = (entry.fileName as unknown as Buffer).toString("utf8");
        entries.push({
          path: entryPath,
          uncompressedSize: entry.uncompressedSize,
          isSymlink: isSymlink(entry),
        });
        if (entryPath === "manifest.json") manifestEntry = entry;
        zipFile.readEntry();
      });
      zipFile.on("end", resolve);
      zipFile.on("error", reject);
      zipFile.readEntry();
    });

    const manifestText = manifestEntry ? await readStreamText(zipFile, manifestEntry) : undefined;
    return { entries, manifestText };
  } finally {
    zipFile.close();
  }
}
