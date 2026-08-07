import type { ComponentType, ReactNode } from "react";
import {
  AlertIcon,
  CheckCircleIcon,
  InfoIcon,
  type IconProps,
} from "NextPress/cpanel-components/icons";

// A block notice. The tone is the component, as with the button roles.
interface AlertProps {
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}

interface Tone {
  hook: string;
  role: "alert" | "status";
  box: string;
  icon: string;
  Icon: ComponentType<IconProps>;
}

function Alert({ tone, title, children, className = "" }: AlertProps & { tone: Tone }) {
  return (
    <div
      role={tone.role}
      className={`nextpress-alert nextpress-alert--${tone.hook} flex items-start gap-3 rounded-xl border p-4 ${tone.box} ${className}`.trim()}
    >
      <tone.Icon className={`size-5 shrink-0 ${tone.icon}`} />
      <div className="min-w-0 text-sm">
        {title && (
          <h4 className="mb-1 font-semibold text-gray-800 dark:text-white/90">{title}</h4>
        )}
        {children && <div className="text-gray-600 dark:text-gray-400">{children}</div>}
      </div>
    </div>
  );
}

const ERROR: Tone = {
  hook: "error",
  role: "alert",
  box: "border-error-500 bg-error-50 dark:border-error-500/30 dark:bg-error-500/15",
  icon: "text-error-500",
  Icon: AlertIcon,
};

const SUCCESS: Tone = {
  hook: "success",
  role: "status",
  box: "border-success-500 bg-success-50 dark:border-success-500/30 dark:bg-success-500/15",
  icon: "text-success-500",
  Icon: CheckCircleIcon,
};

const WARNING: Tone = {
  hook: "warning",
  role: "status",
  box: "border-warning-500 bg-warning-50 dark:border-warning-500/30 dark:bg-warning-500/15",
  icon: "text-warning-500",
  Icon: AlertIcon,
};

const INFO: Tone = {
  hook: "info",
  role: "status",
  box: "border-blue-light-500 bg-blue-light-50 dark:border-blue-light-500/30 dark:bg-blue-light-500/15",
  icon: "text-blue-light-500",
  Icon: InfoIcon,
};

export function ErrorAlert(props: AlertProps) {
  return <Alert tone={ERROR} {...props} />;
}

export function SuccessAlert(props: AlertProps) {
  return <Alert tone={SUCCESS} {...props} />;
}

export function WarningAlert(props: AlertProps) {
  return <Alert tone={WARNING} {...props} />;
}

export function InfoAlert(props: AlertProps) {
  return <Alert tone={INFO} {...props} />;
}
