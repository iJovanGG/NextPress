import AddonStylesheet from "NextPress/addon-runtime/slot/AddonStylesheet";
import NextPressClientElement from "NextPress/page-builder/components/NextPressClientElement";
import type { ThemePartData } from "NextPress/registries/types/themes";

// The core Header and Footer: the active theme's part, which brings its own
// bundle and stylesheet. React hoists both tags into <head> once per URL.
export default function ThemePartElement({
  initialData,
}: {
  initialData?: unknown;
  [prop: string]: unknown;
}) {
  const data = initialData as ThemePartData | null | undefined;
  if (!data) return null;

  return (
    <>
      {data.stylesheet && <AddonStylesheet href={data.stylesheet} />}
      {data.script && <script src={data.script} async />}
      {data.script && (
        <NextPressClientElement src={data.script} props={data.props} />
      )}
    </>
  );
}
