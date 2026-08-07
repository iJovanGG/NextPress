"use client";

import { useState } from "react";
import Link from "next/link";

export default function NormalButton({ label }: { label: string }) {
  const [count, setCount] = useState(0);

  return (
    <div>
      <button onClick={() => setCount((c) => c + 1)}>
        {label} {count} times
      </button>
      <Link href="/somewhere">Go somewhere</Link>
    </div>
  );
}
