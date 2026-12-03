import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFieldError, fetchRoomByIdApi } from "../services/api";
import { UserProfile } from "../types/auth";
import { Room } from "../types/room";
import { copyTextToClipboard } from "../utils/clipboard";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Toast } from "../components/ui/Toast";

type RoomLoadStatus = "loading" | "ready" | "not_found" | "error";

function formatDateTime(isoDate?: string): string {
  if (!isoDate) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoDate));
  } catch {
    return "";
  }
}

function RoomPageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando sala de estudio"
      className="space-y-6"
    >
      <span className="sr-only">Cargando los detalles de la sala...</span>
      <div
        aria-hidden="true"
        className="animate-pulse rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="h-6 w-24 rounded-full bg-slate-700/90" />
          <div className="h-6 w-28 rounded-full bg-slate-700/80" />
        </div>
        <div className="mb-3 h-8 w-72 max-w-full rounded-xl bg-slate-700/90" />
        <div className="mb-6 h-4 w-56 rounded bg-slate-700/70" />
        <div className="flex flex-wrap gap-3">
          <div className="h-11 w-40 rounded-xl bg-slate-700/85" />
          <div className="h-11 w-36 rounded-xl bg-slate-700/80" />
        </div>
      </div>

      <div
        aria-hidden="true"
        className="grid animate-pulse gap-6 lg:grid-cols-3"
      >
        <div className="h-64 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 lg:col-span-2" />
        <div className="h-64 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6" />
      </div>
    </div>
  );
}

export function RoomPage({
  roomId,
  initialRoom,
  user,
  token,
  onSessionExpired,
  navigateTo,
  onLogout,
}: {
  roomId: string;
  initialRoom?: Room | null;
  user: UserProfile;
  token: string;
  onSessionExpired: () => void;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const [status, setStatus] = useState<RoomLoadStatus>(
    initialRoom && initialRoom.id === roomId ? "ready" : "loading"
  );
  const [room, setRoom] = useState<Room | null>(
    initialRoom && initialRoom.id === roomId ? initialRoom : null
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [clipboardLiveText, setClipboardLiveText] = useState("");

  const copyTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const loadRoom = useCallback(
    async (showSkeleton = true) => {
      if (showSkeleton) {
        setStatus("loading");
      }
      setErrorMessage("");
      try {
        const response = await fetchRoomByIdApi(tokenRef.current, roomId);
        if (!mountedRef.current) return;
        if (response.data) {
          setRoom(response.data);
          setStatus("ready");
        } else {
          setRoom(null);
          setStatus("not_found");
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof ApiFieldError) {
          if (err.status === 401) {
            onSessionExpired();
            return;
          }
          if (err.status === 404) {
            setRoom(null);
            setErrorMessage(
              err.message ||
                "No encontramos la sala solicitada. Verifica el ID o vuelve al panel."
            );
            setStatus("not_found");
            return;
          }
        }
        const message =
          err instanceof Error
            ? err.message
            : "No pudimos cargar los datos de la sala. Inténtalo de nuevo.";
        setErrorMessage(message);
        setStatus("error");
      }
    },
    [roomId, onSessionExpired]
  );

  useEffect(() => {
    const hasMatchingPreview = Boolean(
      initialRoom && initialRoom.id === roomId
    );
    void loadRoom(!hasMatchingPreview);
  }, [loadRoom, initialRoom, roomId]);

  useEffect(() => {
    if (room?.name) {
      document.title = `${room.name} | StudyRoom`;
    } else if (status === "not_found") {
      document.title = "Sala no encontrada | StudyRoom";
    } else {
      document.title = "Sala de estudio | StudyRoom";
    }
  }, [room?.name, status]);

  const handleCopyId = async () => {
    if (!room) return;
    const ok = await copyTextToClipboard(room.id);
    if (!ok) {
      setToastMessage("No fue posible copiar el ID al portapapeles.");
      return;
    }

    setCopied(true);
    setToastMessage(`ID ${room.id} copiado al portapapeles`);

    setClipboardLiveText("");
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        setClipboardLiveText(
          `ID de sala ${room.id} copiado al portapapeles`
        );
      }
    });

    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setCopied(false);
      }
    }, 2500);
  };

  const isHost = Boolean(room && room.hostId === user.uid);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500/40">
      <PostLoginHeader
        currentPath="/salas"
        user={user}
        navigateTo={navigateTo}
        onLogout={onLogout}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-6 focus:outline-none sm:px-6 lg:px-8 lg:pt-10"
      >
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {clipboardLiveText}
        </div>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigateTo("/dashboard")}
            className="min-h-11 px-4 text-xs sm:text-sm"
          >
            <Icon name="arrowLeft" size={16} />
            Volver al panel
          </Button>
        </div>

        {status === "loading" && <RoomPageSkeleton />}

        {status === "not_found" && (
          <section
            aria-labelledby="room-not-found-heading"
            className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-8 text-center shadow-2xl shadow-black/10 sm:p-12"
          >
            <div
              className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-red-50 text-[#D92323]"
              aria-hidden="true"
            >
              <Icon name="alertCircle" size={30} />
            </div>
            <h1
              id="room-not-found-heading"
              className="text-2xl font-extrabold text-white"
            >
              Sala no encontrada
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
              {errorMessage ||
                "La sala que buscas no existe o fue eliminada por su anfitrión."}
            </p>
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                variant="danger"
                onClick={() => navigateTo("/dashboard")}
              >
                <Icon name="arrowLeft" size={17} />
                Volver al panel
              </Button>
            </div>
          </section>
        )}

        {status === "error" && (
          <section
            aria-labelledby="room-error-heading"
            className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
          >
            <h1
              id="room-error-heading"
              className="mb-3 text-xl font-extrabold text-white"
            >
              No pudimos cargar esta sala
            </h1>
            <Alert variant="error" className="mb-5">
              {errorMessage}
            </Alert>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                type="button"
                variant="danger"
                onClick={() => void loadRoom()}
              >
                <Icon name="refresh" size={17} />
                Reintentar
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigateTo("/dashboard")}
              >
                <Icon name="arrowLeft" size={17} />
                Volver al panel
              </Button>
            </div>
          </section>
        )}

        {status === "ready" && room && (
          <div className="space-y-6">
            <section
              aria-labelledby="room-detail-heading"
              className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                      <Icon name="checkCircle" size={13} />
                      {room.isActive ? "Sala activa" : "Sala inactiva"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-300">
                      <Icon name="shield" size={13} />
                      {isHost ? "Anfitrión" : "Participante"}
                    </span>
                  </div>

                  <h1
                    id="room-detail-heading"
                    className="break-words text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                  >
                    {room.name}
                  </h1>

                  <p className="text-sm text-slate-400">
                    Creada por{" "}
                    <strong className="font-bold text-slate-200">
                      @{room.hostUsername}
                    </strong>
                    {room.createdAt ? (
                      <> · {formatDateTime(room.createdAt)}</>
                    ) : null}
                  </p>
                </div>

                <div className="flex flex-col gap-3 rounded-2xl border border-slate-700/90 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      ID de la sala
                    </p>
                    <code className="mt-0.5 block font-mono text-base font-extrabold tracking-wide text-slate-100">
                      {room.id}
                    </code>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleCopyId()}
                    aria-label={`Copiar ID de la sala ${room.name}: ${room.id}`}
                    className="min-h-11 shrink-0 px-4 text-xs sm:text-sm"
                  >
                    <Icon name={copied ? "check" : "copy"} size={16} />
                    <span>{copied ? "¡ID copiado!" : "Copiar ID"}</span>
                  </Button>
                </div>
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <section
                aria-labelledby="workspace-stage-heading"
                className="flex flex-col justify-between rounded-3xl border border-dashed border-slate-700 bg-slate-900/55 p-6 sm:p-8 lg:col-span-2"
              >
                <div>
                  <div className="mb-4 flex items-center gap-2 text-indigo-400">
                    <Icon name="video" size={18} />
                    <span className="text-xs font-bold uppercase tracking-[0.16em]">
                      Espacio colaborativo
                    </span>
                  </div>
                  <h2
                    id="workspace-stage-heading"
                    className="text-xl font-extrabold text-white"
                  >
                    Tu sala está lista para estudiar
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Comparte el código{" "}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-extrabold text-slate-100">
                      {room.id}
                    </code>{" "}
                    con tus compañeros para que puedan unirse a esta sesión de
                    estudio. Aquí se integrarán el audio, el video y la pantalla
                    compartida en tiempo real.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-700/80 bg-white p-4 text-xs font-semibold text-slate-300">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <Icon name="users" size={16} />
                    Participantes activos: 1
                  </span>
                  <span aria-hidden="true">•</span>
                  <span>
                    Rol actual:{" "}
                    <strong className="text-slate-100">
                      {isHost ? "Administrador / Anfitrión" : "Estudiante"}
                    </strong>
                  </span>
                </div>
              </section>

              <section
                aria-labelledby="workspace-chat-heading"
                className="flex flex-col justify-between rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-xl shadow-black/5"
              >
                <div>
                  <div className="mb-3 flex items-center gap-2 text-indigo-400">
                    <Icon name="messageSquare" size={18} />
                    <span className="text-xs font-bold uppercase tracking-[0.16em]">
                      Chat de sala
                    </span>
                  </div>
                  <h2
                    id="workspace-chat-heading"
                    className="text-lg font-extrabold text-white"
                  >
                    Canal listo
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    El canal de mensajería para{" "}
                    <strong className="text-slate-200">{room.name}</strong> está
                    preparado y vinculado al identificador{" "}
                    <code className="font-mono text-xs font-bold text-indigo-300">
                      {room.id}
                    </code>
                    .
                  </p>
                </div>

                <div className="mt-6 rounded-2xl border border-dashed border-slate-600 bg-white/80 p-4 text-center text-xs font-semibold text-slate-400">
                  Aún no hay mensajes en esta sala.
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <Toast
        message={toastMessage}
        variant="success"
        onDismiss={() => setToastMessage("")}
      />

      <footer className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-400">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA
      </footer>
    </div>
  );
}
