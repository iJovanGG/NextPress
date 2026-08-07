import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import Link from "next/link";

// The admin panel's button. Variants are roles rather than colours, so a
// destructive action stays destructive if the palette changes.
export type AdminButtonVariant = "primary" | "secondary" | "danger" | "link";
export type AdminButtonSize = "sm" | "md";

// Theme hook: lets a stylesheet restyle a role without knowing which utility
// classes built it.
const HOOK = "nextpress-button";

const BASE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<AdminButtonVariant, string> = {
  primary: "bg-brand-500 text-white shadow-theme-xs hover:bg-brand-600",
  secondary:
    "bg-white text-gray-700 ring-1 ring-gray-300 ring-inset hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-400 dark:ring-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-300",
  danger: "bg-error-500 text-white shadow-theme-xs hover:bg-error-600",
  link: "text-brand-500 hover:text-brand-600 hover:underline dark:text-brand-400",
};

const SIZES: Record<AdminButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2.5 text-sm",
};

// A link button is text in a sentence, so padding would misalign it.
const LINK_SIZES: Record<AdminButtonSize, string> = {
  sm: "text-xs",
  md: "text-sm",
};

export interface AdminButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  // Appended, so a caller can add layout without losing the variant.
  className?: string;
  children?: ReactNode;
}

export default function AdminButton({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: AdminButtonProps) {
  const sizing = variant === "link" ? LINK_SIZES[size] : SIZES[size];

  return (
    <button
      // Defaulted to "button": the HTML default submits any enclosing form.
      type={type}
      className={`${HOOK} ${HOOK}--${variant} ${HOOK}--${size} ${BASE} ${VARIANTS[variant]} ${sizing} ${className}`.trim()}
      {...props}
    />
  );
}

// The variant is the component, so a call site names the role it means rather
// than passing a string that reads as configuration.
export type AdminButtonRoleProps = Omit<AdminButtonProps, "variant">;

export function PrimaryAdminButton(props: AdminButtonRoleProps) {
  return <AdminButton variant="primary" {...props} />;
}

export function SecondaryAdminButton(props: AdminButtonRoleProps) {
  return <AdminButton variant="secondary" {...props} />;
}

export function DangerAdminButton(props: AdminButtonRoleProps) {
  return <AdminButton variant="danger" {...props} />;
}

export function LinkAdminButton(props: AdminButtonRoleProps) {
  return <AdminButton variant="link" {...props} />;
}

// A navigation that looks like the primary button, such as "Add New".
export function PrimaryAdminLink({
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link
      className={`${HOOK} ${HOOK}--primary ${BASE} ${VARIANTS.primary} ${SIZES.md} ${className}`.trim()}
      {...props}
    />
  );
}

// A navigation that looks like the secondary button, such as "Settings".
export function SecondaryAdminLink({
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link
      className={`${HOOK} ${HOOK}--secondary ${BASE} ${VARIANTS.secondary} ${SIZES.md} ${className}`.trim()}
      {...props}
    />
  );
}
