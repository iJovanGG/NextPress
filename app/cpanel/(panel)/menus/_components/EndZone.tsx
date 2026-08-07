"use client";

import { useDroppable } from "@dnd-kit/core";
import { END_ZONE } from "./shared";

export default function EndZone() {
  const { setNodeRef, isOver } = useDroppable({ id: END_ZONE });

  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-16 items-center justify-center rounded border border-dashed text-sm text-gray-500 ${
        isOver ? "border-brand-400" : "border-gray-300 dark:border-gray-700"
      }`}
    >
      Drop menu items here
    </div>
  );
}
