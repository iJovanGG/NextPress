// The variants an upload asks for, read from its `sizes` metadata: `label=size`
// pairs such as `large=1200,thumb=400`. The app signs the value, so a bad one
// is a bug in the app and not something to repair.

export interface RequestedSize {
  label: string;
  size: number;
}

export type ParsedSizes =
  | { ok: true; sizes: RequestedSize[] }
  | { ok: false; reason: string };

// The label becomes part of an object key, so it must not hold a path.
const LABEL = /^[a-z]+$/;
const WHOLE_NUMBER = /^[1-9][0-9]*$/;

// Absent is a failure and empty is not: empty means the app asked for no
// variants.
export function parseSizes(value: string | undefined): ParsedSizes {
  if (value === undefined) return { ok: false, reason: "no sizes metadata" };
  if (value === "") return { ok: true, sizes: [] };

  const sizes: RequestedSize[] = [];

  for (const pair of value.split(",")) {
    const [label, size, ...extra] = pair.split("=");

    if (label === undefined || size === undefined || extra.length > 0) {
      return { ok: false, reason: `sizes metadata has a bad pair: ${JSON.stringify(pair)}` };
    }
    if (!LABEL.test(label)) {
      return { ok: false, reason: `sizes metadata has a bad label: ${JSON.stringify(label)}` };
    }
    if (!WHOLE_NUMBER.test(size)) {
      return { ok: false, reason: `sizes metadata has a bad size: ${JSON.stringify(size)}` };
    }

    sizes.push({ label, size: Number(size) });
  }

  return { ok: true, sizes };
}
