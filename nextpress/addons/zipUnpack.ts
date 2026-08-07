import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type yauzl from "yauzl";
import { resolveWithinDir } from "NextPress/addons/managers/diskManager";
import { ZipLimitError, openZip } from "NextPress/addons/zipReader";

// Writes the entries of a zip below `destDir`. The bytes are counted as they are
// written, whatever the central directory declared, and the unpack stops past `maxBytes`.

interface ByteLimit {
  written: number;
  max: number;
}

function countBytes(limit: ByteLimit): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      limit.written += chunk.length;
      if (limit.written > limit.max) {
        done(new ZipLimitError(`The zip is larger than ${limit.max / (1024 * 1024)} MB when unpacked`));
        return;
      }
      done(null, chunk);
    },
  });
}

function openEntry(zipFile: yauzl.ZipFile, entry: yauzl.Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) => {
    zipFile.openReadStream(entry, (error, stream) => (error ? reject(error) : resolve(stream)));
  });
}

async function writeEntry(
  zipFile: yauzl.ZipFile,
  entry: yauzl.Entry,
  destDir: string,
  limit: ByteLimit
): Promise<void> {
  const entryPath = (entry.fileName as unknown as Buffer).toString("utf8");
  const target = resolveWithinDir(destDir, entryPath);
  if (!target) throw new Error(`"${entryPath}" points outside the addon folder`);

  if (entryPath.endsWith("/")) {
    await mkdir(target, { recursive: true });
    return;
  }

  await mkdir(path.dirname(target), { recursive: true });
  const stream = await openEntry(zipFile, entry);
  await pipeline(stream, countBytes(limit), createWriteStream(target));
}

export async function unpackZip(zipPath: string, destDir: string, maxBytes: number): Promise<void> {
  const zipFile = await openZip(zipPath);
  const limit: ByteLimit = { written: 0, max: maxBytes };

  try {
    await new Promise<void>((resolve, reject) => {
      zipFile.on("error", reject);
      zipFile.on("end", resolve);
      zipFile.on("entry", (entry: yauzl.Entry) => {
        writeEntry(zipFile, entry, destDir, limit).then(() => zipFile.readEntry(), reject);
      });
      zipFile.readEntry();
    });
  } finally {
    zipFile.close();
  }
}
