import React, { useEffect, useId, useRef } from "react";
import { Alert } from "./Alert";
import { Button } from "./Button";
import { Icon } from "./Icon";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  loadingText?: string;
  destructive?: boolean;
  error?: string;
  errorAction?: React.ReactNode;
  returnFocusToRef?: React.RefObject<HTMLElement>;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  loading = false,
  loadingText,
  destructive = false,
  error,
  errorAction,
  returnFocusToRef,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const previousActiveRef = useRef<HTMLElement | null>(null);

  // Foco inicial al abrir y retorno exacto del foco al botón que abrió el modal al cerrar
  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        previousActiveRef.current = document.activeElement as HTMLElement | null;
      }
      wasOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      window.requestAnimationFrame(() => {
        cancelBtnRef.current?.focus();
      });
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const fallbackTarget = previousActiveRef.current;
      previousActiveRef.current = null;
      window.requestAnimationFrame(() => {
        const target = returnFocusToRef?.current || fallbackTarget;
        if (target && target.isConnected) {
          target.focus();
        }
      });
    }
  }, [open, returnFocusToRef]);

  // Focus Trap (Tab / Shift+Tab) y tecla Escape (WCAG 2.2 AA)
  useEffect(() => {
    if (!open) return;

    const getFocusableElements = (): HTMLElement[] => {
      if (!dialogRef.current) return [];
      return Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!loading) {
          onCancel();
        }
        return;
      }

      if (event.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          event.preventDefault();
          dialog.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !dialog.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialog.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (!dialog.contains(event.target as Node)) {
        const focusables = getFocusableElements();
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          dialog.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2d1d1b]/65 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        aria-busy={loading || undefined}
        tabIndex={-1}
        className="w-full max-w-lg rounded-3xl border border-red-300/80 bg-slate-800 p-6 shadow-2xl shadow-black/30 focus:outline-none sm:p-7"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-red-100 text-[#DC2626]"
              aria-hidden="true"
            >
              <Icon name="alertCircle" size={22} />
            </span>
            <h2
              id={titleId}
              className="text-lg font-extrabold leading-snug text-white sm:text-xl"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Cerrar ventana de confirmación"
            className="app-focus grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-700 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div
          id={descId}
          className="mb-5 text-sm leading-relaxed text-slate-200"
        >
          {description}
        </div>

        {error && (
          <Alert variant="error" className="mb-5">
            <div className="space-y-2.5">
              <p>{error}</p>
              {errorAction}
            </div>
          </Alert>
        )}

        <div className="flex flex-col-reverse gap-3 border-t border-slate-700/80 pt-5 sm:flex-row sm:justify-end">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="app-focus min-h-12 w-full rounded-xl border border-slate-600 bg-white px-5 text-sm font-bold text-slate-100 shadow-sm transition hover:border-slate-500 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {cancelLabel}
          </button>
          <Button
            type="button"
            variant={destructive ? "danger" : "primary"}
            loading={loading}
            loadingText={loadingText || "Procesando..."}
            onClick={onConfirm}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
