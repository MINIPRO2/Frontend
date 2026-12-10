import React, { FormEvent, useEffect, useId, useRef, useState } from "react";
import { ApiFieldError, updateRoomApi } from "../../services/api";
import { Room } from "../../types/room";
import {
  ROOM_NAME_HELP_TEXT,
  ROOM_NAME_MAX_LENGTH,
  validateRoomName,
} from "../../utils/validation";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { TextField } from "../ui/TextField";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

export function EditRoomModal({
  open,
  room,
  token,
  returnFocusToRef,
  onClose,
  onRoomUpdated,
  onSessionExpired,
}: {
  open: boolean;
  room: Room | null;
  token: string;
  returnFocusToRef?: React.RefObject<HTMLElement>;
  onClose: () => void;
  onRoomUpdated: (room: Room) => void;
  onSessionExpired: () => void;
}) {
  const titleId = useId();
  const descId = useId();

  const [roomName, setRoomName] = useState("");
  const [nameError, setNameError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [saving, setSaving] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && room) {
      wasOpenRef.current = true;
      setRoomName(room.name);
      setNameError("");
      setGeneralError("");
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      window.requestAnimationFrame(() => {
        returnFocusToRef?.current?.focus();
      });
    }
  }, [open, room, returnFocusToRef]);

  // Focus Trap (Tab / Shift+Tab) y tecla Escape (WCAG 2.2 AA)
  useEffect(() => {
    if (!open) return;

    const getFocusables = (): HTMLElement[] => {
      if (!dialogRef.current) return [];
      return Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!saving) {
          onClose();
        }
        return;
      }

      if (event.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const focusables = getFocusables();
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
        const focusables = getFocusables();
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
  }, [open, saving, onClose]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!room) return;
    setGeneralError("");

    const validationErr = validateRoomName(roomName);
    if (validationErr) {
      setNameError(validationErr);
      inputRef.current?.focus();
      return;
    }

    const trimmed = roomName.trim();
    if (trimmed === room.name.trim()) {
      onClose();
      return;
    }

    setNameError("");
    setSaving(true);

    try {
      const response = await updateRoomApi(token, room.id, { name: trimmed });
      if (response.data) {
        onRoomUpdated(response.data);
      } else {
        setGeneralError(
          "No se recibió la confirmación de la sala actualizada. Inténtalo de nuevo."
        );
      }
    } catch (err) {
      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          onClose();
          onSessionExpired();
          return;
        }
        if (err.status === 403) {
          setGeneralError(
            err.message || "Solo el anfitrión puede editar esta sala."
          );
          return;
        }
        if (err.field === "name" || err.status === 400) {
          setNameError(err.message);
          inputRef.current?.focus();
          return;
        }
        setGeneralError(err.message);
        return;
      }

      setGeneralError(
        "No pudimos actualizar la sala en este momento. Revisa tu conexión e inténtalo de nuevo."
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open || !room) return null;

  const trimmedLength = roomName.trim().length;
  const exceedsLimit = trimmedLength > ROOM_NAME_MAX_LENGTH;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2d1d1b]/65 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        aria-busy={saving || undefined}
        tabIndex={-1}
        className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-800 p-6 shadow-2xl shadow-black/30 focus:outline-none sm:p-7"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#D92323]"
              aria-hidden="true"
            >
              <Icon name="edit" size={20} />
            </span>
            <div>
              <h2
                id={titleId}
                className="text-lg font-extrabold leading-snug text-white sm:text-xl"
              >
                Editar nombre de la sala
              </h2>
              <p
                id={descId}
                className="mt-1 text-sm leading-relaxed text-slate-400"
              >
                Cambia el nombre visible para la sala{" "}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-slate-100">
                  {room.id}
                </code>
                . El cambio se reflejará de inmediato para todos los conectados.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar ventana de edición de sala"
            className="app-focus grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-700 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        {generalError && (
          <Alert variant="error" className="mb-4">
            {generalError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate aria-busy={saving}>
          <TextField
            id="edit-room-name"
            name="roomName"
            label="Nombre de la sala"
            type="text"
            icon="book"
            required
            disabled={saving}
            inputRef={inputRef}
            value={roomName}
            onChange={(e) => {
              setRoomName(e.target.value);
              if (nameError) setNameError("");
              if (generalError) setGeneralError("");
            }}
            placeholder="Ej. Cálculo Integral — Grupo 2"
            helpText={ROOM_NAME_HELP_TEXT}
            error={nameError}
            labelAction={
              <span
                aria-hidden="true"
                className={`font-mono text-xs font-bold ${
                  exceedsLimit ? "text-[#D92323]" : "text-slate-400"
                }`}
              >
                {trimmedLength}/{ROOM_NAME_MAX_LENGTH}
              </span>
            }
            containerClassName="mb-6"
          />

          <div className="flex flex-col-reverse gap-3 border-t border-slate-700/80 pt-5 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={onClose}
              className="w-full sm:w-auto sm:min-w-[130px]"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={saving}
              loadingText="Guardando cambios..."
              className="w-full sm:w-auto sm:min-w-[160px]"
            >
              <Icon name="check" size={17} />
              Guardar cambios
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
