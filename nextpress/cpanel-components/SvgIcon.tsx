// Renders icon SVG code from NextPress/icons/iconValue. The code is sized to
// this box, so the class sets the size and the colour.
export default function SvgIcon({ svg, className = "" }: { svg: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex [&>svg]:size-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
