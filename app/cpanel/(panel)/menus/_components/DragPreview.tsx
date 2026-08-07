import type { DragData } from "./shared";

export default function DragPreview({ data, count }: { data: DragData; count: number }) {
  const text =
    count > 1
      ? `${count} items`
      : data.kind === "entry"
        ? data.label || "(no label)"
        : data.item.text;

  return (
    <div className="w-fit max-w-xs truncate rounded-lg border border-brand-400 bg-white px-3 py-2 text-sm shadow-theme-lg dark:bg-gray-900">
      {text}
    </div>
  );
}
