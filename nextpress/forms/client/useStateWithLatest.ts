"use client";

import { useRef, useState } from "react";

// The state, and a ref that holds the latest value at once, for a read right after an update.
export function useStateWithLatest<Value>(initial: Value) {
  const [value, setValue] = useState(initial);
  const latest = useRef(value);

  function update(updated: Value) {
    latest.current = updated;
    setValue(updated);
  }

  return [value, latest, update] as const;
}
