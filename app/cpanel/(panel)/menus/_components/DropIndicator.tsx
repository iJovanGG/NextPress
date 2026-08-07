import { INDENT } from "./shared";

export default function DropIndicator({ depth }: { depth: number }) {
  return (
    <div
      style={{ marginLeft: depth * INDENT }}
      className="h-9 rounded-lg border-2 border-dashed border-brand-400"
    />
  );
}
