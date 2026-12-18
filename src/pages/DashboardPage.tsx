import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiFieldError,
  deleteRoomApi,
  fetchMyRoomsApi,
  joinRoomApi,
} from "../services/api";
import { UserProfile } from "../types/auth";
import { Room } from "../types/room";
import { copyTextToClipboard } from "../utils/clipboard";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { CreateRoomModal } from "../components/rooms/CreateRoomModal";
import { EditRoomModal } from "../components/rooms/EditRoomModal";
import { Alert, AlertVariant } from "../components/ui/Alert";
import { AvatarBadgeContent } from "../components/ui/AvatarBadge";
import { Button } from "../components/ui/Button";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { TextField } from "../components/ui/TextField";
import { Toast, ToastVariant } from "../components/ui/Toast";

export type SessionSyncStatus = "idle" | "loading" | "success" | "error";
type RoomsLoadStatus = "loading" | "ready" | "error";
type RoomFilterTab = "all" | "hosted" | "joined";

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
  flashVariant = "success",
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
  flashVariant?: AlertVariant;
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
  const [roomFilter, setRoomFilter] = useState<RoomFilterTab>("all");

  // Estados de US-08: Unirse a una sala por ID
  const [joinRoomId, setJoinRoomId] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);

  // Estados de modales (US-06 crear, US-07 editar/eliminar)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [deletingRoom, setDeletingRoom] = useState<Room | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [copiedRoomId, setCopiedRoomId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState<ToastVariant>("success");
  const [politeAnnouncement, setPoliteAnnouncement] = useState("");

  const headerCreateBtnRef = useRef<HTMLButtonElement>(null);
  const emptyCreateBtnRef = useRef<HTMLButtonElement>(null);
  const joinInputRef = useRef<HTMLInputElement>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);
  const editTriggerRef = useRef<HTMLElement | null>(null);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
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

  const announcePolite = useCallback((text: string) => {
    setPoliteAnnouncement("");
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        setPoliteAnnouncement(text);
      }
    });
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      setToastVariant(variant);
      setToastMessage(message);
    },
    []
  );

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

  const hostedRoomsCount = useMemo(
    () => rooms.filter((r) => r.hostId === user.uid).length,
    [rooms, user.uid]
  );

  const joinedRoomsCount = useMemo(
    () => rooms.filter((r) => r.hostId !== user.uid).length,
    [rooms, user.uid]
  );

  const filteredRooms = useMemo(() => {
    if (roomFilter === "hosted") {
      return rooms.filter((r) => r.hostId === user.uid);
    }
    if (roomFilter === "joined") {
      return rooms.filter((r) => r.hostId !== user.uid);
    }
    return rooms;
  }, [rooms, roomFilter, user.uid]);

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

  const handleJoinRoomSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanedId = joinRoomId.trim();

    if (!cleanedId) {
      setJoinError(
        "Escribe o pega el ID de la sala para continuar (ej. SR-482910)."
      );
      joinInputRef.current?.focus();
      return;
    }

    setJoinRoomId(cleanedId);
    setJoinError("");
    setJoiningRoom(true);
    announcePolite("Verificando sala...");

    try {
      const response = await joinRoomApi(tokenRef.current, cleanedId);
      if (!mountedRef.current) return;

      if (response.data) {
        const joinedRoom = response.data;
        setRooms((prev) => [
          joinedRoom,
          ...prev.filter((item) => item.id !== joinedRoom.id),
        ]);
        setJoinRoomId("");
        onEnterRoom(joinedRoom);
        return;
      }

      setJoinError("La sala indicada no existe o ha sido eliminada");
      joinInputRef.current?.focus();
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          onSessionExpired();
          return;
        }
        if (err.status === 404) {
          setJoinError("La sala indicada no existe o ha sido eliminada");
          joinInputRef.current?.focus();
          return;
        }
        setJoinError(err.message);
        joinInputRef.current?.focus();
        return;
      }
      setJoinError(
        "No pudimos verificar la sala en este momento. Revisa tu conexión e inténtalo de nuevo."
      );
      joinInputRef.current?.focus();
    } finally {
      if (mountedRef.current) {
        setJoiningRoom(false);
      }
    }
  };

  const handleOpenEditModal = (
    room: Room,
    triggerEl: HTMLButtonElement | null
  ) => {
    editTriggerRef.current = triggerEl;
    setEditingRoom(room);
  };

  const handleRoomUpdated = (updatedRoom: Room) => {
    setRooms((prev) =>
      prev.map((item) => (item.id === updatedRoom.id ? updatedRoom : item))
    );
    setEditingRoom(null);
    showToast(`Nombre actualizado a "${updatedRoom.name}".`, "success");
    announcePolite(`Sala actualizada a ${updatedRoom.name}`);
  };

  const handleOpenDeleteModal = (
    room: Room,
    triggerEl: HTMLButtonElement | null
  ) => {
    deleteTriggerRef.current = triggerEl;
    setDeleteError("");
    setDeletingRoom(room);
  };

  const handleConfirmDeleteRoom = async () => {
    if (!deletingRoom) return;
    setDeleteError("");
    setDeletingLoading(true);

    try {
      await deleteRoomApi(tokenRef.current, deletingRoom.id);
      if (!mountedRef.current) return;
      const deletedName = deletingRoom.name;
      const deletedId = deletingRoom.id;
      setRooms((prev) => prev.filter((item) => item.id !== deletedId));
      setDeletingRoom(null);
      showToast(`La sala "${deletedName}" fue eliminada.`, "success");
      announcePolite(`La sala ${deletedName} fue eliminada correctamente.`);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          setDeletingRoom(null);
          onSessionExpired();
          return;
        }
        if (err.status === 403) {
          setDeleteError(
            err.message || "Solo el anfitrión puede eliminar esta sala."
          );
          return;
        }
        if (err.status === 404) {
          const missingId = deletingRoom.id;
          setRooms((prev) => prev.filter((item) => item.id !== missingId));
          setDeletingRoom(null);
          showToast("Esta sala ya había sido eliminada.", "info");
          return;
        }
        setDeleteError(err.message);
        return;
      }
      setDeleteError(
        "No pudimos eliminar la sala en este momento. Inténtalo de nuevo."
      );
    } finally {
      if (mountedRef.current) {
        setDeletingLoading(false);
      }
    }
  };

  const handleCopyRoomId = async (room: Room) => {
    const ok = await copyTextToClipboard(room.id);
    if (!ok) {
      showToast("No fue posible copiar el ID al portapapeles.", "error");
      return;
    }

    setCopiedRoomId(room.id);
    showToast(`ID ${room.id} copiado al portapapeles`, "success");
    announcePolite(`ID de sala ${room.id} copiado al portapapeles`);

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
        {/* Región aria-live dedicada para anuncios de lector de pantalla sin mover el foco */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {politeAnnouncement}
        </div>

        {flashMessage && (
          <Alert
            variant={flashVariant}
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

        {/* Tarjeta de bienvenida */}
        <section
          aria-labelledby="welcome-heading"
          className="mb-6 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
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
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#91d7b2] bg-[#e6f7ef] px-2.5 py-0.5 text-[11px] font-bold text-[#14533c]">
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
                variant="danger"
                onClick={onLogout}
                className="min-h-11 w-full shrink-0 sm:w-auto"
              >
                <Icon name="logout" size={17} /> Cerrar sesión
              </Button>
            </div>
          </div>
        </section>

        {/* Tarjeta US-08: Unirse a una sala por ID (botón secundario, manteniendo Crear sala como único CTA rojo) */}
        <section
          aria-labelledby="join-room-heading"
          className="mb-8 rounded-3xl border border-slate-700/80 bg-white p-5 shadow-lg shadow-black/5 sm:p-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="lg:max-w-sm">
              <div className="flex items-center gap-2 text-indigo-400">
                <Icon name="doorOpen" size={18} />
                <span className="text-xs font-bold uppercase tracking-[0.16em]">
                  Acceso como invitado
                </span>
              </div>
              <h2
                id="join-room-heading"
                className="mt-1 text-lg font-extrabold tracking-tight text-white sm:text-xl"
              >
                Unirse a una sala
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-400">
                Ingresa o pega el ID que te compartió el anfitrión para entrar
                directamente a la sesión de estudio.
              </p>
            </div>

            <form
              onSubmit={handleJoinRoomSubmit}
              noValidate
              aria-busy={joiningRoom}
              className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-start lg:max-w-xl"
            >
              <TextField
                id="join-room-id-input"
                name="roomId"
                label="ID de la sala"
                type="text"
                icon="link"
                required
                disabled={joiningRoom}
                inputRef={joinInputRef}
                value={joinRoomId}
                onChange={(e) => {
                  setJoinRoomId(e.target.value);
                  if (joinError) setJoinError("");
                }}
                placeholder="Ej. SR-482910"
                autoComplete="off"
                spellCheck={false}
                error={joinError}
                className="font-mono font-bold tracking-wide"
                containerClassName="flex-1"
              />

              <div className="sm:pt-[26px]">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={joiningRoom}
                  loadingText="Verificando sala..."
                  className="w-full shrink-0 sm:w-auto sm:min-w-[175px]"
                >
                  <Icon name="doorOpen" size={17} />
                  Unirse a la sala
                </Button>
              </div>
            </form>
          </div>
        </section>

        {/* Listado de salas (anfitrión + invitado) */}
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
              className="app-focus btn-danger-solid inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-[#DC2626] bg-[#DC2626] px-5 text-sm font-bold text-[#FFFFFF] shadow-lg shadow-red-950/20 transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] active:scale-[.99] sm:w-auto"
            >
              <Icon name="plus" size={18} />
              Crear sala
            </button>
          </div>

          {/* Filtros rápidos cuando el usuario tiene salas propias y también unidas como invitado */}
          {roomsStatus === "ready" &&
            hostedRoomsCount > 0 &&
            joinedRoomsCount > 0 && (
              <div
                role="group"
                aria-label="Filtrar salas por rol"
                className="mb-5 flex flex-wrap gap-2"
              >
                {(
                  [
                    {
                      id: "all" as const,
                      label: `Todas (${rooms.length})`,
                    },
                    {
                      id: "hosted" as const,
                      label: `Como anfitrión (${hostedRoomsCount})`,
                    },
                    {
                      id: "joined" as const,
                      label: `Como invitado (${joinedRoomsCount})`,
                    },
                  ] as const
                ).map((option) => {
                  const active = roomFilter === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRoomFilter(option.id)}
                      className={`app-focus rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        active
                          ? "bg-slate-100 text-[#ffffff] shadow-sm"
                          : "border border-slate-700 bg-white text-slate-300 hover:border-slate-500 hover:text-slate-100"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}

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
                único, o únete arriba a la sala de un compañero usando su código.
              </p>
              <div className="mt-6 flex justify-center">
                <button
                  ref={emptyCreateBtnRef}
                  type="button"
                  onClick={() => openCreateModal(emptyCreateBtnRef.current)}
                  className="app-focus btn-danger-solid inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DC2626] bg-[#DC2626] px-6 text-sm font-bold text-[#FFFFFF] shadow-lg shadow-red-950/20 transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] active:scale-[.99]"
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
              {filteredRooms.map((room) => {
                const isCopied = copiedRoomId === room.id;
                const isHost = room.hostId === user.uid;
                const formattedDate = formatShortDate(room.createdAt);

                return (
                  <li
                    key={room.id}
                    className="flex flex-col justify-between rounded-3xl border border-slate-700/80 bg-slate-800/90 p-5 shadow-xl shadow-black/5 transition hover:border-slate-600"
                  >
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        {isHost ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#91d7b2] bg-[#e6f7ef] px-2.5 py-0.5 text-[11px] font-bold text-[#14533c]">
                            <Icon name="shield" size={12} />
                            Anfitrión
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-600 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-200">
                            <Icon name="users" size={12} />
                            Invitado
                          </span>
                        )}
                        {formattedDate && (
                          <span className="text-xs font-medium text-slate-400">
                            {formattedDate}
                          </span>
                        )}
                      </div>

                      <h3 className="break-words text-lg font-extrabold leading-snug text-white">
                        {room.name}
                      </h3>

                      {!isHost && (
                        <p className="mt-1 text-xs font-medium text-slate-400">
                          Anfitrión:{" "}
                          <strong className="font-bold text-slate-200">
                            @{room.hostUsername}
                          </strong>
                        </p>
                      )}

                      <div className="mt-3 flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          ID:
                        </span>
                        <code className="rounded-lg border border-slate-600/90 bg-white px-2.5 py-1 font-mono text-xs font-extrabold tracking-wide text-slate-100">
                          {room.id}
                        </code>
                      </div>
                    </div>

                    <div className="mt-5 space-y-2.5 border-t border-slate-700/70 pt-4">
                      <div className="flex flex-col gap-2 sm:flex-row">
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
                          className="app-focus inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-[#ffffff] shadow-sm transition hover:bg-slate-200 active:scale-[.99]"
                        >
                          <span>Entrar a la sala</span>
                          <Icon name="arrow" size={15} />
                        </a>
                      </div>

                      {/* Acciones de anfitrión (US-07): visibles SOLO si room.hostId === user.uid */}
                      {isHost && (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={(e) =>
                              handleOpenEditModal(room, e.currentTarget)
                            }
                            aria-label={`Editar sala ${room.name}`}
                            className="min-h-10 flex-1 px-3 text-xs"
                          >
                            <Icon name="edit" size={14} />
                            <span>Editar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            onClick={(e) =>
                              handleOpenDeleteModal(room, e.currentTarget)
                            }
                            aria-label={`Eliminar sala ${room.name}`}
                            className="min-h-10 flex-1 px-3 text-xs shadow-sm"
                          >
                            <Icon name="trash" size={14} />
                            <span>Eliminar</span>
                          </Button>
                        </div>
                      )}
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

      <EditRoomModal
        open={Boolean(editingRoom)}
        room={editingRoom}
        token={token}
        returnFocusToRef={editTriggerRef}
        onClose={() => setEditingRoom(null)}
        onRoomUpdated={handleRoomUpdated}
        onSessionExpired={onSessionExpired}
      />

      <ConfirmModal
        open={Boolean(deletingRoom)}
        title="¿Eliminar esta sala de estudio?"
        description={
          deletingRoom ? (
            <div className="space-y-2.5">
              <p>
                Estás a punto de eliminar definitivamente{" "}
                <strong className="font-extrabold text-slate-100">
                  {deletingRoom.name}
                </strong>{" "}
                (
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-slate-100">
                  {deletingRoom.id}
                </code>
                ).
              </p>
              <p>
                Se borrará todo el historial de mensajes y cualquier participante
                que esté conectado será avisado y devuelto al panel principal.
                Esta acción no se puede deshacer.
              </p>
            </div>
          ) : null
        }
        confirmLabel="Eliminar sala"
        cancelLabel="Cancelar"
        destructive
        loading={deletingLoading}
        loadingText="Eliminando sala..."
        error={deleteError}
        returnFocusToRef={deleteTriggerRef}
        onCancel={() => {
          if (!deletingLoading) {
            setDeletingRoom(null);
            setDeleteError("");
          }
        }}
        onConfirm={() => void handleConfirmDeleteRoom()}
      />

      <Toast
        message={toastMessage}
        variant={toastVariant}
        onDismiss={() => setToastMessage("")}
      />

      <footer className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-400">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA
      </footer>
    </div>
  );
}
