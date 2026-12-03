import React, { FormEvent, useEffect, useId, useRef, useState } from "react";
import { ApiFieldError, createRoomApi } from "../../services/api";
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

export function CreateRoomModal({
  open,
  token,
  returnFocusToRef,
  onClose,
  onRoomCreated,
  onSessionExpired,
}: {
  open: boolean;
  token: string;
  returnFocusToRef?: React.RefObject<HTMLElement>;
  onClose: () => void;
  onRoomCreated: (room: Room) => void;
  onSessionExpired: () => void;
}) {
  const titleId = useId();
  const descId = useId();

  const [roomName, setRoomName] = useState("");
  const [nameError, setNameError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [creating, setCreating] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);
  const closedBySuccessRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      closedBySuccessRef.current = false;
      setRoomName("");
      setNameError("");
      setGeneralError("");
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (!closedBySuccessRef.current) {
        window.requestAnimationFrame(() => {
          returnFocusToRef?.current?.focus();
        });
      }
    }
  }, [open, returnFocusToRef]);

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
        if (!creating) {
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
  }, [open, creating, onClose]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setGeneralError("");

    const validationErr = validateRoomName(roomName);
    if (validationErr) {
      setNameError(validationErr);
      inputRef.current?.focus();
      return;
    }

    setNameError("");
    setCreating(true);

    try {
      const response = await createRoomApi(token, { name: roomName });
      if (response.data) {
        closedBySuccessRef.current = true;
        onRoomCreated(response.data);
      } else {
        setGeneralError(
          "No se recibió la confirmación de la sala creada. Inténtalo de nuevo."
        );
      }
    } catch (err) {
      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          onClose();
          onSessionExpired();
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
        "No pudimos crear la sala en este momento. Revisa tu conexión e inténtalo de nuevo."
      );
    } finally {
      setCreating(false);
    }
  };

  if (!open) return null;

  const trimmedLength = roomName.trim().length;
  const exceedsLimit = trimmedLength > ROOM_NAME_MAX_LENGTH;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2d1d1b]/65 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) {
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
        aria-busy={creating || undefined}
        tabIndex={-1}
        className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-800 p-6 shadow-2xl shadow-black/30 focus:outline-none sm:p-7"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#D92323]"
              aria-hidden="true"
            >
              <Icon name="plus" size={20} />
            </span>
            <div>
              <h2
                id={titleId}
                className="text-lg font-extrabold leading-snug text-white sm:text-xl"
              >
                Crear sala de estudio
              </h2>
              <p
                id={descId}
                className="mt-1 text-sm leading-relaxed text-slate-400"
              >
                Elige un nombre claro para organizar tu sesión. Al crearla se
                generará un ID único y entrarás como anfitrión.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            aria-label="Cerrar ventana de creación de sala"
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

        <form onSubmit={handleSubmit} noValidate aria-busy={creating}>
          <TextField
            id="create-room-name"
            name="roomName"
            label="Nombre de la sala"
            type="text"
            icon="book"
            required
            disabled={creating}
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
              disabled={creating}
              onClick={onClose}
              className="w-full sm:w-auto sm:min-w-[130px]"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={creating}
              loadingText="Creando sala..."
              className="w-full sm:w-auto sm:min-w-[160px]"
            >
              <Icon name="plus" size={17} />
              Crear sala
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
