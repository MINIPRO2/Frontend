import { useEffect, useRef } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) {
        onCancel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100/50 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
        className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-800 p-6 shadow-2xl shadow-black/25"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-red-700">
            <Icon name="alertCircle" size={22} />
            <h2
              id="confirm-modal-title"
              className="text-lg font-extrabold text-white"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Cerrar ventana"
            className="app-focus grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-700 hover:text-slate-100 disabled:opacity-50"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <p
          id="confirm-modal-desc"
          className="mb-6 text-sm leading-relaxed text-slate-300"
        >
          {description}
        </p>

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="app-focus min-h-11 rounded-xl border border-slate-600 bg-white px-4 text-sm font-bold text-slate-100 transition hover:border-slate-500 hover:bg-slate-900 disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <Button
            variant="primary"
            loading={loading}
            onClick={onConfirm}
            className="min-h-11"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
