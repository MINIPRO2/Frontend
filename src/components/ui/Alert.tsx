import React from "react";
import { Icon } from "./Icon";

export type AlertVariant = "error" | "success" | "info";

export function Alert({
  id,
  variant = "info",
  children,
  compact = false,
  onDismiss,
  className = "",
}: {
  id?: string;
  variant?: AlertVariant;
  children: React.ReactNode;
  compact?: boolean;
  onDismiss?: () => void;
  className?: string;
}) {
  const styles: Record<AlertVariant, string> = {
    error: "border border-red-200 bg-red-50 text-red-700",
    success: "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    info: "border border-slate-600/80 bg-white text-slate-200",
  };

  const iconName =
    variant === "error"
      ? "alertCircle"
      : variant === "success"
        ? "checkCircle"
        : "info";

  const role = variant === "error" ? "alert" : "status";
  const ariaLive = variant === "error" ? "assertive" : "polite";

  return (
    <div
      id={id}
      role={role}
      aria-live={ariaLive}
      className={`flex items-start gap-2 rounded-xl ${
        compact ? "px-3 py-2 text-xs" : "px-3.5 py-2.5 text-sm"
      } font-semibold leading-snug ${styles[variant]} ${className}`}
    >
      <Icon
        name={iconName}
        size={compact ? 15 : 18}
        className="mt-0.5 shrink-0"
      />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar aviso"
          className="app-focus -mr-1 -mt-0.5 grid size-6 shrink-0 place-items-center rounded-md opacity-80 transition hover:opacity-100"
        >
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}
