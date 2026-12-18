import React from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "dangerOutline"
  | "link";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  variant = "primary",
  fullWidth = false,
  loading = false,
  loadingText,
  disabled,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonProps) {
  const base =
    "app-focus inline-flex items-center justify-center gap-2.5 font-bold transition active:scale-[.99] disabled:cursor-not-allowed";

  const variants: Record<ButtonVariant, string> = {
    primary:
      "min-h-12 rounded-xl bg-indigo-500 px-5 text-sm text-white shadow-lg shadow-indigo-950/20 hover:bg-indigo-400 disabled:bg-indigo-400 disabled:opacity-75",
    secondary:
      "min-h-12 rounded-xl border border-slate-600 bg-white px-4 text-sm text-slate-100 shadow-sm hover:border-slate-500 hover:bg-slate-900 disabled:opacity-60",
    danger:
      "btn-danger-solid min-h-12 rounded-xl border border-[#DC2626] bg-[#DC2626] px-5 text-sm text-[#FFFFFF] shadow-lg shadow-red-950/20 hover:border-[#B91C1C] hover:bg-[#B91C1C] disabled:border-[#DC2626] disabled:bg-[#DC2626] disabled:opacity-75",
    dangerOutline:
      "min-h-11 rounded-xl border border-red-300 bg-white px-4 text-sm text-red-700 shadow-sm hover:border-red-400 hover:bg-red-50 disabled:opacity-60",
    link: "rounded text-xs font-bold text-indigo-300 underline decoration-indigo-300/60 underline-offset-4 hover:text-indigo-400 hover:decoration-indigo-400 disabled:opacity-60",
  };

  const widthClass = fullWidth ? "w-full" : "";

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${widthClass} ${className}`}
      {...props}
    >
      {loading ? (
        <>
          <Spinner
            tone={
              variant === "primary" || variant === "danger" ? "light" : "brand"
            }
          />
          <span>{loadingText || children}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
