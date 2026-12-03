import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFieldError, fetchMyRoomsApi } from "../services/api";
import { UserProfile } from "../types/auth";
import { Room } from "../types/room";
import { copyTextToClipboard } from "../utils/clipboard";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { CreateRoomModal } from "../components/rooms/CreateRoomModal";
import { Alert } from "../components/ui/Alert";
import { AvatarBadgeContent } from "../components/ui/AvatarBadge";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { Toast } from "../components/ui/Toast";

export type SessionSyncStatus = "idle" | "loading" | "success" | "error";
type RoomsLoadStatus = "loading" | "ready" | "error";

function formatShortDate(isoDate?: string): string {
  if (!isoDate) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(isoDate));
  } catch {
    return "";
  }
}

function RoomsGridSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando tus salas de estudio"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Cargando tus salas de estudio...</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="animate-pulse rounded-3xl border border-slate-700/80 bg-slate-800/90 p-5 shadow-lg shadow-black/5"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="h-5 w-20 rounded-full bg-slate-700/90" />
            <div className="h-4 w-24 rounded bg-slate-700/70" />
          </div>
          <div className="mb-3 h-6 w-3/4 rounded-lg bg-slate-700/90" />
          <div className="mb-5 h-8 w-36 rounded-xl bg-slate-700/75" />
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <div className="h-11 rounded-xl bg-slate-700/80" />
            <div className="h-11 rounded-xl bg-slate-700/90" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage({
  user,
  token,
  sessionStatus,
  sessionError,
  flashMessage,
  onDismissFlash,
  onRetrySession,
  onSessionExpired,
  onEnterRoom,
  navigateTo,
  onLogout,
}: {
  user: UserProfile;
  token: string;
  sessionStatus: SessionSyncStatus;
  sessionError: string;
  flashMessage: string;
  onDismissFlash: () => void;
  onRetrySession: () => void;
  onSessionExpired: () => void;
  onEnterRoom: (room: Room) => void;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const [roomsStatus, setRoomsStatus] = useState<RoomsLoadStatus>("loading");
  const [roomsError, setRoomsError] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [clipboardLiveText, setClipboardLiveText] = useState("");

  const headerCreateBtnRef = useRef<HTMLButtonElement>(null);
  const emptyCreateBtnRef = useRef<HTMLButtonElement>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);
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

  const loadMyRooms = useCallback(async () => {
    setRoomsStatus("loading");
    setRoomsError("");
    try {
      const response = await fetchMyRoomsApi(tokenRef.current);
      if (!mountedRef.current) return;
      setRooms(Array.isArray(response.data) ? response.data : []);
      setRoomsStatus("ready");
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "No pudimos cargar tus salas de estudio. Inténtalo de nuevo.";
      setRoomsError(message);
      setRoomsStatus("error");
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void loadMyRooms();
  }, [loadMyRooms]);

  const openCreateModal = (sourceButton: HTMLButtonElement | null) => {
    modalTriggerRef.current = sourceButton;
    setCreateModalOpen(true);
  };

  const handleRoomCreated = (createdRoom: Room) => {
    setRooms((prev) => [
      createdRoom,
      ...prev.filter((item) => item.id !== createdRoom.id),
    ]);
    setCreateModalOpen(false);
    onEnterRoom(createdRoom);
  };

  const handleCopyRoomId = async (room: Room) => {
    const ok = await copyTextToClipboard(room.id);
    if (!ok) {
      setToastMessage("No fue posible copiar el ID al portapapeles.");
      return;
    }

    setCopiedRoomId(room.id);
    setToastMessage(`ID ${room.id} copiado al portapapeles`);

    // Limpia y reinyecta el texto en la región aria-live="polite" para anunciar incluso copias repetidas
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
        setCopiedRoomId(null);
      }
    }, 2500);
  };

  const fullName = `${user.firstName} ${user.lastName}`.trim() || "Estudiante";
  const fallbackInitials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() ||
    "SM";

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500/40">
      <PostLoginHeader
        currentPath="/dashboard"
        user={user}
        navigateTo={navigateTo}
        onLogout={onLogout}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-8 focus:outline-none sm:px-6 lg:px-8 lg:pt-12"
      >
        {/* Región aria-live dedicada para lectores de pantalla al copiar IDs sin mover el foco */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {clipboardLiveText}
        </div>

        {flashMessage && (
          <Alert
            variant="success"
            onDismiss={onDismissFlash}
            className="mb-6"
          >
            {flashMessage}
          </Alert>
        )}

        {sessionStatus === "loading" && (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-700 bg-white px-4 py-3 text-sm font-semibold text-slate-200 shadow-sm"
          >
            <Spinner tone="brand" />
            <span>Actualizando información de tu perfil...</span>
          </div>
        )}

        {sessionStatus === "error" && sessionError && (
          <Alert variant="error" className="mb-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{sessionError}</span>
              <Button
                variant="secondary"
                onClick={onRetrySession}
                className="min-h-10 shrink-0 px-3.5 text-xs"
              >
                <Icon name="refresh" size={15} />
                Reintentar
              </Button>
            </div>
          </Alert>
        )}

        <section
          aria-labelledby="welcome-heading"
          className="mb-8 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
        >
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span
                className="grid size-14 shrink-0 overflow-hidden place-items-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-600 text-lg font-extrabold text-white shadow-lg shadow-indigo-500/25"
                aria-hidden="true"
              >
                <AvatarBadgeContent
                  avatar={user.avatar}
                  fallback={fallbackInitials}
                />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-400">
                    Panel principal
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    <Icon name="checkCircle" size={12} />
                    Sesión activa
                  </span>
                </div>
                <h1
                  id="welcome-heading"
                  className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                >
                  ¡Bienvenido, {fullName}!
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
                  {user.username && (
                    <span className="font-bold text-indigo-300">
                      @{user.username}
                    </span>
                  )}
                  <span aria-hidden="true">•</span>
                  <span className="break-all">{user.email}</span>
                </div>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row">
              <Button
                variant="secondary"
                onClick={() => navigateTo("/perfil")}
                className="min-h-11 w-full shrink-0 sm:w-auto"
              >
                <Icon name="user" size={17} /> Mi Perfil
              </Button>
              <Button
                variant="dangerOutline"
                onClick={onLogout}
                className="w-full shrink-0 sm:w-auto"
              >
                <Icon name="logout" size={17} /> Cerrar sesión
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="rooms-title">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-indigo-400">
                <Icon name="grid" size={18} />
                <span className="text-xs font-bold uppercase tracking-[.16em]">
                  Tu espacio de estudio
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                <h2
                  id="rooms-title"
                  className="text-xl font-extrabold tracking-tight text-white sm:text-2xl"
                >
                  Mis salas de estudio
                </h2>
                {roomsStatus === "ready" && rooms.length > 0 && (
                  <span className="inline-flex items-center rounded-full border border-slate-700 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-300">
                    {rooms.length} {rooms.length === 1 ? "sala" : "salas"}
                  </span>
                )}
              </div>
            </div>

            <button
              ref={headerCreateBtnRef}
              type="button"
              onClick={() => openCreateModal(headerCreateBtnRef.current)}
              className="app-focus btn-danger-solid inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#D92323] px-5 text-sm font-bold text-white shadow-lg shadow-red-950/20 transition hover:bg-[#B91C1C] active:scale-[.99] sm:w-auto"
            >
              <Icon name="plus" size={18} />
              Crear sala
            </button>
          </div>

          {roomsStatus === "loading" && <RoomsGridSkeleton />}

          {roomsStatus === "error" && (
            <Alert variant="error" className="mb-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{roomsError}</span>
                <Button
                  variant="secondary"
                  onClick={() => void loadMyRooms()}
                  className="min-h-10 shrink-0 px-3.5 text-xs"
                >
                  <Icon name="refresh" size={15} />
                  Reintentar
                </Button>
              </div>
            </Alert>
          )}

          {roomsStatus === "ready" && rooms.length === 0 && (
            <div className="rounded-3xl border border-dashed border-slate-700 bg-slate-900/45 px-6 py-14 text-center sm:py-16">
              <div
                className="mx-auto mb-5 grid size-20 place-items-center rounded-full bg-slate-800 text-indigo-300"
                aria-hidden="true"
              >
                <Icon name="book" size={34} />
              </div>
              <h3 className="text-xl font-bold text-white">
                Aún no has creado salas. ¡Crea la primera!
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
                Organiza tus sesiones colaborativas generando una sala con un ID
                único para compartir con tus compañeros de estudio.
              </p>
              <div className="mt-6 flex justify-center">
                <button
                  ref={emptyCreateBtnRef}
                  type="button"
                  onClick={() => openCreateModal(emptyCreateBtnRef.current)}
                  className="app-focus btn-danger-solid inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#D92323] px-6 text-sm font-bold text-white shadow-lg shadow-red-950/20 transition hover:bg-[#B91C1C] active:scale-[.99]"
                >
                  <Icon name="plus" size={18} />
                  Crear sala
                </button>
              </div>
            </div>
          )}

          {roomsStatus === "ready" && rooms.length > 0 && (
            <ul
              aria-label="Lista de tus salas de estudio"
              className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
            >
              {rooms.map((room) => {
                const isCopied = copiedRoomId === room.id;
                const formattedDate = formatShortDate(room.createdAt);

                return (
                  <li
                    key={room.id}
                    className="flex flex-col justify-between rounded-3xl border border-slate-700/80 bg-slate-800/90 p-5 shadow-xl shadow-black/5 transition hover:border-slate-600"
                  >
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                          <Icon name="shield" size={12} />
                          Anfitrión
                        </span>
                        {formattedDate && (
                          <span className="text-xs font-medium text-slate-400">
                            {formattedDate}
                          </span>
                        )}
                      </div>

                      <h3 className="break-words text-lg font-extrabold leading-snug text-white">
                        {room.name}
                      </h3>

                      <div className="mt-3 flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          ID:
                        </span>
                        <code className="rounded-lg border border-slate-600/90 bg-white px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide text-slate-100">
                          {room.id}
                        </code>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-col gap-2.5 border-t border-slate-700/70 pt-4 sm:flex-row">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void handleCopyRoomId(room)}
                        aria-label={`Copiar ID de la sala ${room.name}: ${room.id}`}
                        className="min-h-11 flex-1 px-3 text-xs"
                      >
                        <Icon name={isCopied ? "check" : "copy"} size={15} />
                        <span>{isCopied ? "¡ID copiado!" : "Copiar ID"}</span>
                      </Button>

                      <a
                        href={`/salas/${encodeURIComponent(room.id)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onEnterRoom(room);
                        }}
                        aria-label={`Entrar a la sala ${room.name}`}
                        className="app-focus btn-danger-solid inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D92323] px-3 text-xs font-bold text-white shadow-md shadow-red-950/15 transition hover:bg-[#B91C1C]"
                      >
                        <span>Entrar a la sala</span>
                        <Icon name="arrow" size={15} />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      <CreateRoomModal
        open={createModalOpen}
        token={token}
        returnFocusToRef={modalTriggerRef}
        onClose={() => setCreateModalOpen(false)}
        onRoomCreated={handleRoomCreated}
        onSessionExpired={onSessionExpired}
      />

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
