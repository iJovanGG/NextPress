import type { ReactNode } from "react";

export interface ChildrenWrapperProps {
  children?: ReactNode;
  accepts?: string | string[];
  excludes?: string | string[];
  full?: boolean;
  // Refuses every drop and hides the "drop here" affordance.
  locked?: boolean;
  onDropElement?: (
    elementId: string,
    index: number,
    movingKey?: string
  ) => void;
  classes?: string;
  // Builder only: shown after the children, and instead of the drop text when empty.
  end?: ReactNode;
}

export default function ChildrenWrapper({
  children,
  classes,
}: ChildrenWrapperProps) {
  return <div className={classes ?? "contents"}>{children}</div>;
}
