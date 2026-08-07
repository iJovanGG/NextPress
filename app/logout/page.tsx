"use client";

import { useEffect } from "react";

// Logs out on mount, not on render: a prefetch renders the page but runs no
// effect, so it cannot log anyone out.
export default function LogoutPage() {
  useEffect(() => {
    fetch("/api/auth/logout", { method: "POST" }).finally(() => {
      window.location.replace("/");
    });
  }, []);

  return <p className="p-6 text-sm text-zinc-500">Logging out…</p>;
}
