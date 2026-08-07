import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";

// References the browser resolves without the addon: any scheme (http:, data:,
// ...), protocol-relative and site-absolute paths, and fragments.
const IGNORED_REFERENCE = /^([a-z][a-z\d+.-]*:|\/|#)/i;

// The file a url() names: percent-decoded, without ?query or #fragment.
function referencedPath(url) {
  const bare = url.replace(/[?#].*$/, "");
  try {
    return decodeURIComponent(bare);
  } catch {
    return bare;
  }
}

// Code and build input are never served, so a stylesheet may not name them.
const FORBIDDEN_REFERENCE = /\.([cm]?[jt]sx?)$/i;

const toPosix = (file) => file.split(path.sep).join("/");

const outsideSrc = (relative) =>
  relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

// The files a declared path stylesheet references through @import and url(),
// followed through each referenced .css file. Returns src-relative POSIX paths:
// `css` is the declared file plus each imported one, to copy; `files` is every
// referenced file, for the allow-list. Throws on a reference that names no file,
// leaves src/, or names code or a manifest.
export function stylesheetFiles(srcDir, entry) {
  const label = `stylesheet "${entry.name}"`;
  const declared = path.resolve(srcDir, entry.url);
  const relativeDeclared = path.relative(srcDir, declared);

  if (outsideSrc(relativeDeclared) || !isFile(declared)) {
    throw new Error(`${label}: "${entry.url}" is not a file in src/`);
  }
  if (!/\.css$/i.test(declared)) {
    throw new Error(`${label}: "${entry.url}" is not a .css file`);
  }

  const seen = new Set([declared]);
  const css = [toPosix(relativeDeclared)];
  const files = [];

  const walk = (file) => {
    const from = toPosix(path.relative(srcDir, file));
    const { dependencies = [] } = transform({
      filename: file,
      code: readFileSync(file),
      analyzeDependencies: true,
    });

    for (const { url } of dependencies) {
      if (IGNORED_REFERENCE.test(url)) continue;

      // font.woff2?#iefix -> font.woff2
      const target = path.resolve(path.dirname(file), referencedPath(url));
      const relative = path.relative(srcDir, target);

      if (outsideSrc(relative)) {
        throw new Error(`${label}: ${from} references "${url}", which is outside src/`);
      }
      if (FORBIDDEN_REFERENCE.test(target) || path.basename(target) === "manifest.json") {
        throw new Error(`${label}: ${from} references "${url}", which is code or a manifest`);
      }
      if (!isFile(target)) {
        throw new Error(`${label}: ${from} references "${url}", which does not exist`);
      }
      if (seen.has(target)) continue;
      seen.add(target);

      files.push(toPosix(relative));
      if (/\.css$/i.test(target)) {
        css.push(toPosix(relative));
        walk(target);
      }
    }
  };

  walk(declared);
  return { css, files };
}
