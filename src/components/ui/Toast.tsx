import { useEffect } from "react";
import { Icon } from "./Icon";

export type ToastVariant = "success" | "error" | "info";

export function Toast({
  message,
  variant = "success",
  onDismiss,
  durationMs = 6000,
}: {
  message: string;
  variant?: ToastVariant;
  onDismiss: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!message || durationMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs, onDismiss]);

  const variantClasses: Record<ToastVariant, string> = {
    success: "border-emerald-300 bg-white text-emerald-300 shadow-emerald-950/15",
    error: "border-red-300 bg-red-50 text-red-700 shadow-red-950/15",
    info: "border-slate-600 bg-white text-slate-100 shadow-black/15",
  };

  const iconName =
    variant === "error"
      ? "alertCircle"
      : variant === "success"
        ? "checkCircle"
        : "info";

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : "polite"}
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end sm:inset-x-auto sm:bottom-6 sm:right-6"
    >
      {message ? (
        <div
          className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold shadow-2xl ${variantClasses[variant]}`}
        >
          <Icon name={iconName} size={20} className="mt-0.5 shrink-0" />
          <p className="min-w-0 flex-1 leading-snug">{message}</p>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar notificación"
            className="app-focus -mr-1 -mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg opacity-80 transition hover:bg-slate-800 hover:opacity-100"
          >
            <Icon name="x" size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
