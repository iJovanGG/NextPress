import { fileURLToPath } from "node:url";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export interface ClientBundle {
  src: string;
  stylesheet?: string;
}

// The bundle a ClientSlot stub names. The stub only knows its child's file
// ("file:///.../components/PostsTable.mjs", resolved against its own URL), so
// the host maps that to the URL the file is served at, plus the child's
// stylesheet. Undefined when the file is not an active addon's.
export function clientBundle(fileUrl: string): ClientBundle | undefined {
  let diskPath: string;
  try {
    diskPath = fileURLToPath(fileUrl);
  } catch {
    return undefined;
  }

  const file = nextpressRegistries.files.atDiskPath(diskPath);
  return file ? { src: file.src ?? file.url, stylesheet: file.stylesheet } : undefined;
}
