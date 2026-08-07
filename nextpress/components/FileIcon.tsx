import { extensionOf, fileIconSvg } from "NextPress/icons/fileIcon";
import SvgIcon from "NextPress/cpanel-components/SvgIcon";

// The icon of a file that has no picture to show, labelled with its extension.
export default function FileIcon({ filename, className }: { filename: string; className?: string }) {
  return <SvgIcon svg={fileIconSvg(extensionOf(filename))} className={className} />;
}
