import type { ReactNode } from "react";

// A region marker. Splicing happens before display, so it renders nothing itself.
export default function PageContentElement({
  children,
}: {
  children?: ReactNode;
}) {
  return <>{children}</>;
}
