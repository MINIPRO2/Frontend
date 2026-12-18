import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ApiFieldError,
  deleteRoomApi,
  fetchRoomMessagesApi,
  joinRoomApi,
} from "../services/api";
import {
  createRoomRealtimeClient,
  RoomRealtimeClient,
  SocketConnectionStatus,
} from "../services/realtime";
import { useRoomAv } from "../hooks/useRoomAv";
import { UserProfile } from "../types/auth";
import {
  ChatMessage,
  PinnedMessage,
  Room,
  RoomAvDevices,
  RoomMemberProfile,
  RoomParticipant,
  RoomParticipantRole,
} from "../types/room";
import { copyTextToClipboard } from "../utils/clipboard";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { EditRoomModal } from "../components/rooms/EditRoomModal";
import {
  LiveGridParticipant,
  ParticipantVideoCard,
} from "../components/rooms/ParticipantVideoCard";
import { RoomDeviceIcon } from "../components/rooms/RoomDeviceIcon";
import { Alert, AlertVariant } from "../components/ui/Alert";
import { AvatarBadgeContent } from "../components/ui/AvatarBadge";
import { Button } from "../components/ui/Button";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { Toast, ToastVariant } from "../components/ui/Toast";

type RoomLoadStatus = "loading" | "ready" | "not_found" | "error";
type MessagesLoadStatus = "idle" | "loading" | "ready" | "error";
type MobilePanelTab = "live" | "chat";

const MAX_MESSAGE_LENGTH = 2000;
const SCROLL_BOTTOM_THRESHOLD_PX = 64;

const QUICK_GREETING_CHIPS = [
  "¡Hola equipo! 👋",
  "¿Empezamos con el taller?",
  "¿Qué tema vamos a repasar hoy? 📚",
] as const;

const STUDY_EMOJIS = [
  "👋",
  "😊",
  "👍",
  "🎉",
  "📚",
  "✏️",
  "💡",
  "❓",
  "🔥",
  "✅",
] as const;

function formatMessageTime(isoDate?: string): string {
  if (!isoDate) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(isoDate));
  } catch {
    return "";
  }
}

function resolveMessageAuthor(message: ChatMessage): string {
  if (message.authorDeleted) return "Usuario eliminado";
  if (message.senderUsername?.trim()) return message.senderUsername.trim();
  if (message.senderName?.trim()) return message.senderName.trim();
  return "Estudiante";
}

function getInitials(label: string): string {
  const cleaned = label.replace(/^@/, "").trim();
  if (!cleaned) return "SR";
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function mergeMessagesChronologically(
  base: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const msg of base) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
}

function normalizeParticipantsBySocket(
  list: RoomParticipant[]
): RoomParticipant[] {
  const bySocket = new Map<string, RoomParticipant>();
  for (const participant of list) {
    if (!participant?.socketId) continue;
    bySocket.set(participant.socketId, {
      ...participant,
      devices: {
        audio: Boolean(participant.devices?.audio),
        video: Boolean(participant.devices?.video),
      },
    });
  }
  return Array.from(bySocket.values());
}

function getVideoGridLayoutClasses(totalParticipants: number): string {
  // Móvil (< lg): 1 columna para 1–2 personas, 2 columnas para 3+ (scroll normal)
  const mobileCols = totalParticipants <= 2 ? "grid-cols-1" : "grid-cols-2";

  // Escritorio (lg+): cuadrícula estilo Google Meet / Discord llenando el 100% del alto disponible
  if (totalParticipants <= 1) {
    return `${mobileCols} lg:grid-cols-1 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden`;
  }
  if (totalParticipants === 2) {
    return `${mobileCols} lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden`;
  }
  if (totalParticipants <= 4) {
    return `${mobileCols} lg:grid-cols-2 lg:grid-rows-[repeat(2,minmax(0,1fr))] lg:overflow-hidden`;
  }
  if (totalParticipants <= 6) {
    return `${mobileCols} lg:grid-cols-3 lg:grid-rows-[repeat(2,minmax(0,1fr))] lg:overflow-hidden`;
  }
  if (totalParticipants <= 9) {
    return `${mobileCols} lg:grid-cols-3 lg:grid-rows-[repeat(3,minmax(0,1fr))] lg:overflow-hidden`;
  }
  return `${mobileCols} lg:grid-cols-3 lg:auto-rows-[minmax(180px,1fr)] lg:overflow-y-auto overscroll-contain`;
}

function RoomPageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando sala de estudio"
      className="grid flex-1 min-h-0 animate-pulse gap-4 overflow-hidden lg:h-full lg:max-h-full lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-1 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-[20px] 2xl:grid-cols-[minmax(0,1fr)_400px]"
    >
      <span className="sr-only">Cargando los detalles de la sala...</span>
      <div
        aria-hidden="true"
        className="flex min-h-[480px] flex-col gap-4 overflow-hidden rounded-[24px] border border-[#EFE3DD] bg-[#FFFDFB] p-5 shadow-[0_10px_30px_rgba(74,42,34,0.06)] lg:h-full lg:min-h-0"
      >
        <div className="h-5 w-32 shrink-0 rounded-full bg-[#EFE3DD]" />
        <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 rounded-[16px] bg-[#F8EEE8] p-4 sm:grid-cols-2 lg:grid-rows-1">
          <div className="min-h-[160px] rounded-[16px] bg-[#EFE3DD] lg:h-full lg:min-h-0" />
          <div className="min-h-[160px] rounded-[16px] bg-[#EFE3DD] lg:h-full lg:min-h-0" />
        </div>
        <div className="flex shrink-0 gap-2.5">
          <div className="h-10 w-40 rounded-full bg-[#EFE3DD]" />
          <div className="h-10 w-36 rounded-full bg-[#EFE3DD]" />
        </div>
      </div>
      <div
        aria-hidden="true"
        className="min-h-[320px] rounded-[24px] border border-[#EFE3DD] bg-[#FFFFFF] p-5 shadow-[0_10px_30px_rgba(74,42,34,0.06)] lg:h-full lg:min-h-0"
      />
    </div>
  );
}

function VideoGridSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando participantes en vivo"
      className="grid h-full w-full flex-1 min-h-0 animate-pulse grid-cols-1 grid-rows-1 gap-3"
    >
      <span className="sr-only">Conectando con los participantes de la sala…</span>
      <div
        aria-hidden="true"
        className="flex h-full w-full min-h-0 flex-col overflow-hidden rounded-[16px] border border-[#EFE3DD] bg-[#FFFDFB] shadow-sm"
      >
        <div className="min-h-[176px] w-full flex-1 bg-[#EFE3DD]/80 lg:min-h-0" />
        <div className="shrink-0 space-y-2 p-3">
          <div className="h-4 w-36 rounded bg-[#EFE3DD]" />
          <div className="flex gap-2">
            <div className="h-6 w-28 rounded-full bg-[#F5EBE6]" />
            <div className="h-6 w-28 rounded-full bg-[#F5EBE6]" />
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatHistorySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando historial del chat"
      className="space-y-3 py-2"
    >
      <span className="sr-only">Cargando historial de mensajes...</span>
      {[false, true, false].map((isOwn, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className={`flex animate-pulse ${isOwn ? "justify-end" : "justify-start"}`}
        >
          <div className="w-4/5 max-w-xs space-y-2 rounded-2xl border border-[#EFE3DD] bg-[#FFFDFB] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="h-3.5 w-24 rounded bg-[#EFE3DD]" />
              <div className="h-3 w-10 rounded bg-[#F5EBE6]" />
            </div>
            <div className="h-4 w-full rounded bg-[#F5EBE6]" />
            <div className="h-4 w-2/3 rounded bg-[#F8EEE8]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function RoomPage({
  roomId,
  initialRoom,
  user,
  token,
  onSessionExpired,
  onRoomDeletedNotice,
  navigateTo,
  onLogout,
}: {
  roomId: string;
  initialRoom?: Room | null;
  user: UserProfile;
  token: string;
  onSessionExpired: () => void;
  onRoomDeletedNotice?: (message: string, variant?: AlertVariant) => void;
  navigateTo: (path: string, options?: { replace?: boolean }) => void;
  onLogout: () => void;
}) {
  const hasMatchingInitial = Boolean(
    initialRoom && initialRoom.id.toUpperCase() === roomId.toUpperCase()
  );

  const [status, setStatus] = useState<RoomLoadStatus>(
    hasMatchingInitial ? "ready" : "loading"
  );
  const [room, setRoom] = useState<Room | null>(
    hasMatchingInitial ? initialRoom || null : null
  );
  const [errorMessage, setErrorMessage] = useState("");

  // Estado de Socket.IO, presencia AV y escritura
  const [realtimeClient, setRealtimeClient] =
    useState<RoomRealtimeClient | null>(null);
  const [localSocketId, setLocalSocketId] = useState<string | null>(null);
  const [iceServersFromJoin, setIceServersFromJoin] = useState<
    RTCIceServer[] | null
  >(null);
  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>("connecting");
  const [connectionDetail, setConnectionDetail] = useState("");
  const [onlineParticipants, setOnlineParticipants] = useState<
    RoomParticipant[]
  >([]);
  const [knownMembers, setKnownMembers] = useState<RoomMemberProfile[]>([]);
  const [hasSyncedPresence, setHasSyncedPresence] = useState(false);
  const [typingUids, setTypingUids] = useState<Record<string, string>>({});

  // Control global de audio de los demás participantes (WCAG S4-C09)
  const [remoteVolume, setRemoteVolume] = useState(1);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);

  // Mensajes fijados
  const [pinnedMessage, setPinnedMessage] = useState<PinnedMessage | null>(
    initialRoom?.pinnedMessage || null
  );
  const [pinnedBannerDismissed, setPinnedBannerDismissed] = useState(false);

  // Estado de historial y chat en tiempo real (US-10 y US-11)
  const [messagesStatus, setMessagesStatus] =
    useState<MessagesLoadStatus>("idle");
  const [messagesError, setMessagesError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatInputError, setChatInputError] = useState("");
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [unreadMobileChatCount, setUnreadMobileChatCount] = useState(0);

  // Herramientas del compositor de chat
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [resourcePopoverOpen, setResourcePopoverOpen] = useState(false);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [resourceError, setResourceError] = useState("");

  // Pestaña activa en móvil (< lg): «En vivo (N)» y «Chat»
  const [mobileTab, setMobileTab] = useState<MobilePanelTab>("live");

  // Modales de anfitrión (US-07)
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Retroalimentación accesible (Toast + copiar + regiones aria-live="polite")
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastVariant, setToastVariant] = useState<ToastVariant>("success");
  const [chatLiveAnnouncement, setChatLiveAnnouncement] = useState("");
  const [statusLiveAnnouncement, setStatusLiveAnnouncement] = useState("");

  // Referencias
  const realtimeClientRef = useRef<RoomRealtimeClient | null>(null);
  const liveDevicesBridgeRef = useRef<RoomAvDevices>({
    audio: false,
    video: false,
  });
  const stopAvCleanupRef = useRef<() => void>(() => {});
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const deleteBtnRef = useRef<HTMLButtonElement>(null);
  const tabButtonRefs = useRef<
    Record<MobilePanelTab, HTMLButtonElement | null>
  >({
    live: null,
    chat: null,
  });

  const isAtBottomRef = useRef(true);
  const pendingAutoScrollRef = useRef<"none" | "instant" | "smooth">("none");
  const mobileTabRef = useRef<MobilePanelTab>("live");
  mobileTabRef.current = mobileTab;
  const onlineParticipantsRef = useRef<RoomParticipant[]>([]);
  onlineParticipantsRef.current = onlineParticipants;
  const deletingBySelfRef = useRef(false);
  const handledDeletionRef = useRef(false);
  const copyIdTimerRef = useRef<number | null>(null);
  const copyLinkTimerRef = useRef<number | null>(null);
  const localTypingTimerRef = useRef<number | null>(null);
  const isLocallyTypingRef = useRef(false);
  const mountedRef = useRef(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const onRoomDeletedNoticeRef = useRef(onRoomDeletedNotice);
  onRoomDeletedNoticeRef.current = onRoomDeletedNotice;

  const userFullName = useMemo(() => {
    const full = `${user.firstName} ${user.lastName}`.trim();
    return full || user.username || "Estudiante";
  }, [user.firstName, user.lastName, user.username]);

  const userDisplayName = useMemo(() => {
    if (userFullName.trim()) return userFullName.trim();
    if (user.username?.trim()) return user.username.trim();
    return "Estudiante";
  }, [user.username, userFullName]);
  const userDisplayNameRef = useRef(userDisplayName);
  userDisplayNameRef.current = userDisplayName;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyIdTimerRef.current) window.clearTimeout(copyIdTimerRef.current);
      if (copyLinkTimerRef.current) window.clearTimeout(copyLinkTimerRef.current);
      if (localTypingTimerRef.current) {
        window.clearTimeout(localTypingTimerRef.current);
      }
    };
  }, []);

  // Bloquea el scroll del documento principal en escritorio (lg+) mientras se está en la sala
  useEffect(() => {
    document.documentElement.classList.add("room-desktop-lock");
    document.body.classList.add("room-desktop-lock");
    return () => {
      document.documentElement.classList.remove("room-desktop-lock");
      document.body.classList.remove("room-desktop-lock");
    };
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      setToastVariant(variant);
      setToastMessage(message);
    },
    []
  );

  // Anuncio aria-live="polite" para mensajes nuevos sin robar el foco
  const announceChatPolite = useCallback((text: string) => {
    setChatLiveAnnouncement("");
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        setChatLiveAnnouncement(text);
      }
    });
  }, []);

  // Anuncio aria-live="polite" para presencia y estado AV sin robar el foco
  const announceStatusPolite = useCallback((text: string) => {
    setStatusLiveAnnouncement("");
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        setStatusLiveAnnouncement(text);
      }
    });
  }, []);

  const scrollChatToBottom = useCallback((smooth = false) => {
    const container = chatScrollRef.current;
    if (!container) return;
    if (smooth) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    } else {
      container.scrollTop = container.scrollHeight;
    }
    isAtBottomRef.current = true;
    setUnreadBelowCount(0);
  }, []);

  // Ejecuta el auto-scroll únicamente dentro del contenedor del chat tras renderizar nuevos mensajes
  useEffect(() => {
    const mode = pendingAutoScrollRef.current;
    if (mode === "none") return;
    pendingAutoScrollRef.current = "none";
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        scrollChatToBottom(mode === "smooth");
      }
    });
  }, [messages.length, scrollChatToBottom]);

  const handleChatScroll = useCallback(() => {
    const container = chatScrollRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const atBottom = distanceFromBottom <= SCROLL_BOTTOM_THRESHOLD_PX;
    isAtBottomRef.current = atBottom;
    if (atBottom) {
      setUnreadBelowCount(0);
    }
  }, []);

  const upsertKnownMember = useCallback(
    (incoming: {
      uid: string;
      fullName?: string | null;
      username?: string | null;
      avatar?: string | null;
      isHost?: boolean;
    }) => {
      if (!incoming.uid) return;
      setKnownMembers((prev) => {
        const idx = prev.findIndex((m) => m.uid === incoming.uid);
        if (idx === -1) {
          const fallbackName =
            incoming.fullName?.trim() ||
            incoming.username?.trim() ||
            "Estudiante";
          return [
            ...prev,
            {
              uid: incoming.uid,
              firstName: fallbackName.split(" ")[0] || fallbackName,
              lastName: fallbackName.split(" ").slice(1).join(" "),
              fullName: fallbackName,
              username: incoming.username?.trim() || null,
              avatar: incoming.avatar?.trim() || null,
              isHost: Boolean(incoming.isHost),
            },
          ];
        }
        const existing = prev[idx];
        const nextFullName =
          incoming.fullName?.trim() || existing.fullName || "Estudiante";
        const nextUsername = incoming.username?.trim() || existing.username;
        const nextAvatar = incoming.avatar?.trim() || existing.avatar;
        if (
          nextFullName === existing.fullName &&
          nextUsername === existing.username &&
          nextAvatar === existing.avatar
        ) {
          return prev;
        }
        const clone = [...prev];
        clone[idx] = {
          ...existing,
          fullName: nextFullName,
          username: nextUsername,
          avatar: nextAvatar,
        };
        return clone;
      });
    },
    []
  );

  // 1. Cargar y registrar participación en la sala (POST /api/rooms/:id/join)
  const loadAndJoinRoom = useCallback(
    async (showSkeleton = true) => {
      if (showSkeleton) {
        setStatus("loading");
      }
      setErrorMessage("");
      try {
        const response = await joinRoomApi(tokenRef.current, roomId);
        if (!mountedRef.current) return;
        if (response.data) {
          setRoom(response.data);
          setPinnedMessage(response.data.pinnedMessage || null);
          setPinnedBannerDismissed(false);
          if (Array.isArray(response.members) && response.members.length > 0) {
            setKnownMembers(response.members);
          }
          setStatus("ready");
        } else {
          setRoom(null);
          setErrorMessage("La sala indicada no existe o ha sido eliminada");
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
            setErrorMessage("La sala indicada no existe o ha sido eliminada");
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
    deletingBySelfRef.current = false;
    handledDeletionRef.current = false;
    const matchesPreview = Boolean(
      initialRoom && initialRoom.id.toUpperCase() === roomId.toUpperCase()
    );
    void loadAndJoinRoom(!matchesPreview);
  }, [loadAndJoinRoom, initialRoom, roomId]);

  // 2. Actualizar <title> accesible (WCAG 2.4.2)
  useEffect(() => {
    if (room?.name) {
      document.title = `${room.name} | StudyRoom`;
    } else if (status === "not_found") {
      document.title = "Sala no encontrada | StudyRoom";
    } else {
      document.title = "Sala de estudio | StudyRoom";
    }
  }, [room?.name, status]);

  // 3. Cargar historial inicial de mensajes desde Firestore vía backend-api (US-11)
  const loadInitialMessages = useCallback(
    async (targetRoomId: string, silentSync = false) => {
      if (!silentSync) {
        setMessagesStatus("loading");
        setMessagesError("");
      }
      try {
        const res = await fetchRoomMessagesApi(tokenRef.current, targetRoomId);
        if (!mountedRef.current) return;
        const incoming = Array.isArray(res.data) ? res.data : [];

        setMessages((prev) =>
          silentSync
            ? mergeMessagesChronologically(prev, incoming)
            : mergeMessagesChronologically(incoming, prev)
        );
        if (!silentSync) {
          setHasMoreMessages(Boolean(res.hasMore));
          setMessagesStatus("ready");
          pendingAutoScrollRef.current = "instant";
          window.requestAnimationFrame(() => {
            if (mountedRef.current) {
              scrollChatToBottom(false);
            }
          });
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (err instanceof ApiFieldError && err.status === 401) {
          onSessionExpired();
          return;
        }
        if (!silentSync) {
          setMessagesError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar el historial del chat."
          );
          setMessagesStatus("error");
        }
      }
    },
    [onSessionExpired, scrollChatToBottom]
  );

  const canonicalRoomId = status === "ready" && room ? room.id : null;
  const isHost = Boolean(room && room.hostId === user.uid);
  const roomHostIdRef = useRef<string>("");
  roomHostIdRef.current = room?.hostId || "";
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  useEffect(() => {
    if (!canonicalRoomId) return;
    setMessages([]);
    setHasMoreMessages(false);
    setUnreadBelowCount(0);
    setUnreadMobileChatCount(0);
    isAtBottomRef.current = true;
    void loadInitialMessages(canonicalRoomId, false);
  }, [canonicalRoomId, loadInitialMessages]);

  // 4. Conexión Socket.IO con presencia AV, señalización WebRTC, chat y ciclo de vida
  useEffect(() => {
    if (!canonicalRoomId) {
      setRealtimeClient(null);
      setLocalSocketId(null);
      return;
    }

    setOnlineParticipants([]);
    setHasSyncedPresence(false);
    setTypingUids({});
    setIceServersFromJoin(null);

    const client = createRoomRealtimeClient({
      token: tokenRef.current,
      roomId: canonicalRoomId,
      displayName: userDisplayNameRef.current,
      role: isHostRef.current ? "Anfitrión" : "Invitado",
      getCurrentDevices: () => liveDevicesBridgeRef.current,
      callbacks: {
        onConnected: (socketId) => {
          if (!mountedRef.current) return;
          setLocalSocketId(socketId);
        },
        onIceServers: (servers) => {
          if (!mountedRef.current) return;
          setIceServersFromJoin(servers);
        },
        onStatusChange: (nextStatus, detail) => {
          if (!mountedRef.current) return;
          setConnectionStatus((prev) => {
            if (prev === "connected" && nextStatus === "reconnecting") {
              announceStatusPolite(
                "Conexión interrumpida. Reconectando a la sala..."
              );
            }
            return nextStatus;
          });
          setConnectionDetail(detail || "");
        },
        onRejoined: (rejoinedId) => {
          if (!mountedRef.current) return;
          announceStatusPolite("Reconectado a la sala.");
          showToast("Reconectado a la sala.", "info");
          void loadInitialMessages(rejoinedId, true);
        },
        onParticipants: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          const nextOnline = Array.isArray(payload.participants)
            ? normalizeParticipantsBySocket(payload.participants)
            : [];
          setOnlineParticipants(nextOnline);
          setHasSyncedPresence(true);

          for (const p of nextOnline) {
            upsertKnownMember({
              uid: p.uid,
              fullName: p.name || p.displayName,
              username: p.username,
              avatar: p.avatar || p.picture,
              isHost: p.isHost ?? p.uid === roomHostIdRef.current,
            });
          }
        },
        onUserJoined: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          const joinedName =
            payload.name?.trim() ||
            payload.displayName?.trim() ||
            payload.username?.trim() ||
            "Estudiante";

          upsertKnownMember({
            uid: payload.uid,
            fullName: joinedName,
            username: payload.username,
            avatar: payload.avatar || payload.picture,
            isHost: payload.isHost ?? payload.uid === roomHostIdRef.current,
          });

          if (payload.socketId === client.getSocketId()) return;
          announceStatusPolite(`${joinedName} se unió a la sala.`);
        },
        onUserLeft: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          const leftName =
            payload.name?.trim() ||
            payload.displayName?.trim() ||
            payload.username?.trim() ||
            "Estudiante";

          setOnlineParticipants((prev) =>
            prev.filter((p) => p.socketId !== payload.socketId)
          );
          setTypingUids((prev) => {
            if (!(payload.uid in prev)) return prev;
            const next = { ...prev };
            delete next[payload.uid];
            return next;
          });

          if (payload.socketId === client.getSocketId()) return;
          announceStatusPolite(`${leftName} salió de la sala.`);
        },
        onAvStateChange: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;

          const nextAudio = Boolean(payload.devices?.audio);
          const nextVideo = Boolean(payload.devices?.video);
          const prevParticipant = onlineParticipantsRef.current.find(
            (p) => p.socketId === payload.socketId
          );

          const actorName =
            prevParticipant?.name?.trim() ||
            prevParticipant?.displayName?.trim() ||
            payload.name?.trim() ||
            payload.displayName?.trim() ||
            payload.username?.trim() ||
            "Participante";

          const prevAudio = Boolean(prevParticipant?.devices?.audio);
          const prevVideo = Boolean(prevParticipant?.devices?.video);

          setOnlineParticipants((prev) =>
            prev.map((p) =>
              p.socketId === payload.socketId
                ? { ...p, devices: { audio: nextAudio, video: nextVideo } }
                : p
            )
          );

          if (payload.socketId !== client.getSocketId()) {
            if (prevAudio !== nextAudio) {
              announceStatusPolite(
                nextAudio
                  ? `${actorName} activó el micrófono.`
                  : `${actorName} silenció el micrófono.`
              );
            } else if (prevVideo !== nextVideo) {
              announceStatusPolite(
                nextVideo
                  ? `${actorName} encendió la cámara.`
                  : `${actorName} apagó la cámara.`
              );
            }
          }
        },
        onTyping: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          if (payload.uid === user.uid) return;
          setTypingUids((prev) => {
            if (payload.isTyping) {
              return { ...prev, [payload.uid]: payload.displayName };
            }
            if (!(payload.uid in prev)) return prev;
            const next = { ...prev };
            delete next[payload.uid];
            return next;
          });
        },
        onPinnedUpdated: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          setPinnedMessage(payload.pinnedMessage || null);
          setPinnedBannerDismissed(false);
          if (payload.pinnedMessage) {
            announceStatusPolite(
              `Mensaje fijado: ${payload.pinnedMessage.content}`
            );
          } else {
            announceStatusPolite("Se quitó el mensaje fijado.");
          }
        },
        onChatMessage: (incoming) => {
          if (!mountedRef.current) return;
          if (incoming.roomId.trim() !== canonicalRoomId.trim()) return;

          setMessages((prev) => mergeMessagesChronologically(prev, [incoming]));
          setMessagesStatus((prev) => (prev === "idle" ? "ready" : prev));

          if (incoming.senderId) {
            setTypingUids((prev) => {
              if (!(incoming.senderId! in prev)) return prev;
              const next = { ...prev };
              delete next[incoming.senderId!];
              return next;
            });
          }

          // WCAG 2.2 AA: autor, hora y texto sin mover el foco
          const author = resolveMessageAuthor(incoming);
          const timeText = formatMessageTime(incoming.createdAt);
          announceChatPolite(`${author}, ${timeText}: ${incoming.content}`);

          const isOwnMessage = Boolean(
            incoming.senderId &&
              incoming.senderId.trim() === user.uid.trim()
          );

          if (mobileTabRef.current !== "chat" && !isOwnMessage) {
            setUnreadMobileChatCount((count) => count + 1);
          }

          if (isAtBottomRef.current || isOwnMessage) {
            pendingAutoScrollRef.current = "smooth";
          } else {
            setUnreadBelowCount((count) => count + 1);
          }
        },
        onRoomUpdated: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  name: payload.name,
                  updatedAt: payload.updatedAt || prev.updatedAt,
                }
              : prev
          );
          announceStatusPolite(
            `El anfitrión actualizó el nombre de la sala a ${payload.name}.`
          );
          showToast(
            `Nombre de la sala actualizado a "${payload.name}".`,
            "info"
          );
        },
        onRoomDeleted: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          if (deletingBySelfRef.current || handledDeletionRef.current) return;
          handledDeletionRef.current = true;
          stopAvCleanupRef.current();
          realtimeClientRef.current?.disconnect();
          realtimeClientRef.current = null;
          setRealtimeClient(null);
          const notice = payload.message || "El anfitrión eliminó la sala.";
          onRoomDeletedNoticeRef.current?.(
            payload.roomName ? `${notice} ("${payload.roomName}")` : notice,
            "info"
          );
          navigateTo("/dashboard", { replace: true });
        },
        onRoomError: (payload) => {
          if (!mountedRef.current) return;
          if (payload.error) {
            setChatInputError(payload.error);
          }
        },
      },
    });

    realtimeClientRef.current = client;
    setRealtimeClient(client);

    return () => {
      client.disconnect();
      if (realtimeClientRef.current === client) {
        realtimeClientRef.current = null;
      }
      setRealtimeClient(null);
      setLocalSocketId(null);
    };
  }, [
    canonicalRoomId,
    user.uid,
    announceChatPolite,
    announceStatusPolite,
    loadInitialMessages,
    navigateTo,
    scrollChatToBottom,
    showToast,
    upsertKnownMember,
  ]);

  useEffect(() => {
    realtimeClientRef.current?.updateToken(token);
  }, [token]);

  // Participantes remotos para el motor WebRTC P2P
  const remoteParticipantsForAv = useMemo(() => {
    if (!localSocketId) return [];
    return onlineParticipants.filter(
      (p) => Boolean(p.socketId) && p.socketId !== localSocketId
    );
  }, [onlineParticipants, localSocketId]);

  // 5. Motor WebRTC real (TS-03, US-12, US-13)
  const roomAv = useRoomAv({
    roomId: canonicalRoomId,
    token,
    realtimeClient,
    localSocketId,
    remoteParticipants: remoteParticipantsForAv,
    iceServersFromJoin,
    onAnnounce: announceStatusPolite,
  });

  liveDevicesBridgeRef.current = roomAv.devices;
  stopAvCleanupRef.current = roomAv.stopAllMediaAndConnections;

  // Mapa rápido de perfiles conocidos para enriquecer nombres/avatares en chat y cuadrícula
  const knownMembersByUid = useMemo(() => {
    const map = new Map<string, RoomMemberProfile>();
    for (const member of knownMembers) {
      map.set(member.uid, member);
    }
    return map;
  }, [knownMembers]);

  // Lista ordenada para la cuadrícula «En vivo» (yo primero, luego anfitrión, luego alfabético)
  const liveParticipants: LiveGridParticipant[] = useMemo(() => {
    if (!room) return [];

    const items: LiveGridParticipant[] = [];
    let selfIncluded = false;

    for (const p of onlineParticipants) {
      const isSelf = localSocketId
        ? p.socketId === localSocketId
        : !selfIncluded && p.uid === user.uid;

      if (isSelf) {
        selfIncluded = true;
      }

      const memberProfile = knownMembersByUid.get(p.uid);
      const participantIsHost = Boolean(
        p.isHost ?? p.uid === room.hostId
      );
      const role: RoomParticipantRole = participantIsHost
        ? "Anfitrión"
        : "Invitado";

      const resolvedName = isSelf
        ? userFullName
        : p.name?.trim() ||
          memberProfile?.fullName?.trim() ||
          p.displayName?.trim() ||
          p.username?.trim() ||
          "Estudiante";

      items.push({
        socketId: p.socketId,
        uid: p.uid,
        name: resolvedName,
        username: p.username || memberProfile?.username || null,
        avatar: isSelf
          ? user.avatar || p.avatar || p.picture || null
          : p.avatar || p.picture || memberProfile?.avatar || null,
        role,
        isHost: participantIsHost,
        isSelf,
        devices: isSelf
          ? roomAv.devices
          : {
              audio: Boolean(p.devices?.audio),
              video: Boolean(p.devices?.video),
            },
      });
    }

    if (!selfIncluded) {
      const selfIsHost = room.hostId === user.uid;
      items.unshift({
        socketId: localSocketId || `local-${user.uid}`,
        uid: user.uid,
        name: userFullName,
        username: user.username || null,
        avatar: user.avatar || null,
        role: selfIsHost ? "Anfitrión" : "Invitado",
        isHost: selfIsHost,
        isSelf: true,
        devices: roomAv.devices,
      });
    }

    items.sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      return a.name.localeCompare(b.name, "es");
    });

    return items;
  }, [
    room,
    onlineParticipants,
    localSocketId,
    knownMembersByUid,
    user.uid,
    user.username,
    user.avatar,
    userFullName,
    roomAv.devices,
  ]);

  const otherConnectedCount = useMemo(
    () => liveParticipants.filter((p) => !p.isSelf).length,
    [liveParticipants]
  );

  // Emisión controlada del indicador de escritura (chat:typing)
  const notifyTypingActivity = (hasText: boolean) => {
    if (!room || connectionStatus !== "connected") return;
    if (hasText) {
      if (!isLocallyTypingRef.current) {
        isLocallyTypingRef.current = true;
        realtimeClientRef.current?.sendTyping(room.id, true);
      }
      if (localTypingTimerRef.current) {
        window.clearTimeout(localTypingTimerRef.current);
      }
      localTypingTimerRef.current = window.setTimeout(() => {
        if (isLocallyTypingRef.current && room) {
          isLocallyTypingRef.current = false;
          realtimeClientRef.current?.sendTyping(room.id, false);
        }
      }, 2400);
    } else if (isLocallyTypingRef.current) {
      isLocallyTypingRef.current = false;
      if (localTypingTimerRef.current) {
        window.clearTimeout(localTypingTimerRef.current);
      }
      realtimeClientRef.current?.sendTyping(room.id, false);
    }
  };

  // 6. Cargar mensajes anteriores (US-11 paginación)
  const handleLoadOlderMessages = async () => {
    if (!room || !hasMoreMessages || loadingOlder || messages.length === 0) {
      return;
    }

    const oldest = messages[0];
    const container = chatScrollRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    setLoadingOlder(true);
    try {
      const res = await fetchRoomMessagesApi(
        tokenRef.current,
        room.id,
        oldest.createdAt
      );
      if (!mountedRef.current) return;
      const older = Array.isArray(res.data) ? res.data : [];
      setHasMoreMessages(Boolean(res.hasMore));
      if (older.length > 0) {
        setMessages((prev) => mergeMessagesChronologically(older, prev));
        announceStatusPolite(
          `Se cargaron ${older.length} ${
            older.length === 1 ? "mensaje anterior" : "mensajes anteriores"
          }.`
        );
        window.requestAnimationFrame(() => {
          if (container) {
            const newScrollHeight = container.scrollHeight;
            container.scrollTop =
              prevScrollTop + (newScrollHeight - prevScrollHeight);
          }
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError && err.status === 401) {
        onSessionExpired();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar los mensajes anteriores.",
        "error"
      );
    } finally {
      if (mountedRef.current) {
        setLoadingOlder(false);
      }
    }
  };

  // 7. Enviar mensaje en tiempo real (Enter envía, Shift+Enter nueva línea, bloquea vacíos)
  const submitChatMessage = () => {
    if (!room || sendingMessage) return;
    const trimmed = draftMessage.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setChatInputError(
        `El mensaje supera el máximo de ${MAX_MESSAGE_LENGTH} caracteres.`
      );
      return;
    }

    const client = realtimeClientRef.current;
    if (!client || connectionStatus !== "connected") {
      setChatInputError(
        "Esperando conexión con la sala para enviar el mensaje."
      );
      return;
    }

    notifyTypingActivity(false);
    setChatInputError("");
    setEmojiPickerOpen(false);
    setResourcePopoverOpen(false);
    setSendingMessage(true);

    client.sendChatMessage(
      {
        roomId: room.id,
        content: trimmed,
        senderName: userDisplayName,
      },
      (ack) => {
        if (!mountedRef.current) return;
        setSendingMessage(false);
        if (ack.ok) {
          setDraftMessage("");
          window.requestAnimationFrame(() => {
            chatInputRef.current?.focus({ preventScroll: true });
          });
        } else {
          setChatInputError(
            ack.error || "No fue posible enviar el mensaje. Inténtalo de nuevo."
          );
        }
      }
    );
  };

  const handleChatFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitChatMessage();
  };

  const handleChatKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitChatMessage();
    }
  };

  const insertIntoDraft = (snippet: string) => {
    setDraftMessage((prev) => {
      const next = prev
        ? `${prev}${prev.endsWith(" ") ? "" : " "}${snippet}`
        : snippet;
      return next.slice(0, MAX_MESSAGE_LENGTH);
    });
    if (chatInputError) setChatInputError("");
    notifyTypingActivity(true);
    window.requestAnimationFrame(() => {
      const input = chatInputRef.current;
      if (input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
  };

  const handleQuickGreetingClick = (greeting: string) => {
    setDraftMessage(greeting);
    if (chatInputError) setChatInputError("");
    notifyTypingActivity(true);
    window.requestAnimationFrame(() => {
      const input = chatInputRef.current;
      if (input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(greeting.length, greeting.length);
      }
    });
  };

  const handleInsertResource = (e: FormEvent) => {
    e.preventDefault();
    const cleanedTitle = resourceTitle.trim();
    const cleanedUrl = resourceUrl.trim();
    if (!cleanedUrl) {
      setResourceError("Ingresa el enlace del recurso (https://...).");
      return;
    }
    try {
      const parsed = new URL(cleanedUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        setResourceError("El enlace debe comenzar con https:// o http://.");
        return;
      }
    } catch {
      setResourceError("Escribe una URL válida (ej. https://...).");
      return;
    }
    const formatted = cleanedTitle
      ? `📎 ${cleanedTitle}: ${cleanedUrl}`
      : `📎 Recurso: ${cleanedUrl}`;
    insertIntoDraft(formatted);
    setResourceTitle("");
    setResourceUrl("");
    setResourceError("");
    setResourcePopoverOpen(false);
  };

  const handlePinMessage = (msg: ChatMessage | null) => {
    if (!room || !realtimeClientRef.current) return;
    realtimeClientRef.current.pinMessage(
      room.id,
      msg
        ? {
            id: msg.id,
            content: msg.content,
            senderUsername: msg.senderUsername || msg.senderName || null,
          }
        : null,
      (ack) => {
        if (!mountedRef.current) return;
        if (ack.ok) {
          showToast(
            msg ? "Mensaje fijado en la sala." : "Mensaje fijado removido.",
            "success"
          );
        } else {
          showToast(
            ack.error || "No se pudo actualizar el mensaje fijado.",
            "error"
          );
        }
      }
    );
  };

  // 8. Limpieza completa de tracks, WebRTC y Socket.IO al salir o cerrar sesión
  const stopAllMediaAndConnections = roomAv.stopAllMediaAndConnections;
  const cleanupSessionResources = useCallback(() => {
    if (isLocallyTypingRef.current && room) {
      isLocallyTypingRef.current = false;
      if (localTypingTimerRef.current) {
        window.clearTimeout(localTypingTimerRef.current);
      }
      realtimeClientRef.current?.sendTyping(room.id, false);
    }
    stopAllMediaAndConnections();
    if (room && realtimeClientRef.current) {
      realtimeClientRef.current.leaveRoom(room.id);
      realtimeClientRef.current.disconnect();
      realtimeClientRef.current = null;
    }
    setRealtimeClient(null);
  }, [room, stopAllMediaAndConnections]);

  // Botón «Salir» / «Salir de la sala» (sin modal): detiene tracks, cierra conexiones, emite salida y vuelve a /dashboard
  const handleLeaveRoom = () => {
    const leavingRoomName = room?.name || roomId;
    cleanupSessionResources();
    onRoomDeletedNotice?.(
      `Saliste de la sala «${leavingRoomName}».`,
      "info"
    );
    navigateTo("/dashboard");
  };

  // 9. Copiar ID / Copiar enlace directo
  const handleCopyId = async () => {
    if (!room) return;
    const ok = await copyTextToClipboard(room.id);
    if (!ok) {
      showToast("No fue posible copiar el ID al portapapeles.", "error");
      return;
    }

    setCopiedId(true);
    showToast(`ID ${room.id} copiado al portapapeles`, "success");
    announceStatusPolite(`ID de sala ${room.id} copiado al portapapeles`);

    if (copyIdTimerRef.current) window.clearTimeout(copyIdTimerRef.current);
    copyIdTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setCopiedId(false);
    }, 2500);
  };

  const handleCopyDirectLink = async () => {
    if (!room) return;
    const directUrl = `${window.location.origin}/salas/${encodeURIComponent(
      room.id
    )}`;
    const ok = await copyTextToClipboard(directUrl);
    if (!ok) {
      showToast("No fue posible copiar el enlace al portapapeles.", "error");
      return;
    }

    setCopiedLink(true);
    showToast("Enlace directo de la sala copiado al portapapeles", "success");
    announceStatusPolite("Enlace directo de la sala copiado al portapapeles");

    if (copyLinkTimerRef.current) window.clearTimeout(copyLinkTimerRef.current);
    copyLinkTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setCopiedLink(false);
    }, 2500);
  };

  // 10. Editar y eliminar sala (solo anfitrión — US-07)
  const handleRoomEdited = (updatedRoom: Room) => {
    setRoom(updatedRoom);
    setEditModalOpen(false);
    showToast(`Sala actualizada a "${updatedRoom.name}".`, "success");
    announceStatusPolite(
      `Nombre de la sala actualizado a ${updatedRoom.name}.`
    );
  };

  const handleConfirmDeleteRoom = async () => {
    if (!room) return;
    setDeleteError("");
    setDeletingRoom(true);
    deletingBySelfRef.current = true;

    try {
      await deleteRoomApi(tokenRef.current, room.id);
      if (!mountedRef.current) return;
      handledDeletionRef.current = true;
      const deletedName = room.name;
      roomAv.stopAllMediaAndConnections();
      realtimeClientRef.current?.disconnect();
      realtimeClientRef.current = null;
      setRealtimeClient(null);
      setDeleteModalOpen(false);
      onRoomDeletedNotice?.(
        `La sala "${deletedName}" fue eliminada correctamente.`,
        "success"
      );
      navigateTo("/dashboard", { replace: true });
    } catch (err) {
      deletingBySelfRef.current = false;
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          setDeleteModalOpen(false);
          onSessionExpired();
          return;
        }
        if (err.status === 403) {
          setDeleteError(
            err.message || "Solo el anfitrión puede eliminar esta sala."
          );
          return;
        }
        setDeleteError(err.message);
        return;
      }
      setDeleteError(
        "No fue posible eliminar la sala en este momento. Inténtalo de nuevo."
      );
    } finally {
      if (mountedRef.current) {
        setDeletingRoom(false);
      }
    }
  };

  // Navegación por teclado en pestañas móviles (ArrowLeft, ArrowRight, Home, End)
  const handleMobileTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    current: MobilePanelTab
  ) => {
    const order: MobilePanelTab[] = ["live", "chat"];
    const idx = order.indexOf(current);
    let nextTab: MobilePanelTab | null = null;
    if (e.key === "ArrowRight") {
      nextTab = order[(idx + 1) % order.length];
    } else if (e.key === "ArrowLeft") {
      nextTab = order[(idx - 1 + order.length) % order.length];
    } else if (e.key === "Home") {
      nextTab = order[0];
    } else if (e.key === "End") {
      nextTab = order[order.length - 1];
    }
    if (nextTab) {
      e.preventDefault();
      setMobileTab(nextTab);
      if (nextTab === "chat") {
        setUnreadMobileChatCount(0);
      }
      tabButtonRefs.current[nextTab]?.focus();
    }
  };

  const handleToggleRemoteAudioMute = () => {
    setRemoteAudioMuted((prev) => {
      const next = !prev;
      announceStatusPolite(
        next
          ? "Audio de los demás participantes silenciado."
          : "Audio de los demás participantes activado."
      );
      return next;
    });
  };

  const typingNames = useMemo(() => Object.values(typingUids), [typingUids]);

  const connectionBadge = useMemo(() => {
    switch (connectionStatus) {
      case "connected":
        return {
          label: "Conectado",
          className: "border-[#669681]/40 bg-[#E9F7EE] text-[#176044]",
          spinning: false,
        };
      case "reconnecting":
        return {
          label: "Reconectando…",
          className: "border-[#E6B6AD] bg-[#FFF6F2] text-[#70524F]",
          spinning: true,
        };
      case "disconnected":
        return {
          label: "Desconectado",
          className: "border-[#E6B6AD] bg-[#FFF1EE] text-[#991B1B]",
          spinning: false,
        };
      default:
        return {
          label: "Conectando…",
          className: "border-[#EFE3DD] bg-[#F5EBE6] text-[#553B38]",
          spinning: true,
        };
    }
  }, [connectionStatus]);

  // Botón «Salir» / «Salir de la sala» en barra superior derecha, separado de los controles AV
  const headerLeaveButton =
    status === "ready" && room ? (
      <button
        type="button"
        onClick={handleLeaveRoom}
        title="Salir de la sala y volver al panel"
        className="app-focus inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[#DC2626] bg-[#DC2626] px-[12px] text-[14px] leading-[20px] font-bold text-[#FFFFFF] shadow-sm transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] lg:min-h-[38px] lg:text-[13px]"
      >
        <Icon name="doorOpen" size={16} />
        <span className="lg:hidden">Salir</span>
        <span className="hidden lg:inline">Salir de la sala</span>
      </button>
    ) : undefined;

  const sendDisabled =
    !draftMessage.trim() || sendingMessage || connectionStatus !== "connected";

  const totalParticipants = liveParticipants.length;
  const videoGridClasses = getVideoGridLayoutClasses(totalParticipants);

  const avButtonClass = (kind: "audio" | "video") => {
    const isPending = roomAv.pending[kind];
    const isActive = roomAv.devices[kind];

    if (isPending) {
      return "app-focus inline-flex min-h-[44px] cursor-not-allowed items-center gap-[8px] rounded-full border border-[#CBB1A9] bg-[#F4EBE7] px-[16px] py-[6px] text-[14px] leading-[20px] font-bold text-[#70524F] transition-colors lg:min-h-[38px] lg:gap-1.5 lg:px-3.5 lg:text-[13px] lg:leading-[18px]";
    }
    if (isActive) {
      return "app-focus inline-flex min-h-[44px] items-center gap-[8px] rounded-full border border-[#669681] bg-[#E9F7EE] px-[16px] py-[6px] text-[14px] leading-[20px] font-bold text-[#176044] transition-colors hover:bg-[#D5ECDF] lg:min-h-[38px] lg:gap-1.5 lg:px-3.5 lg:text-[13px] lg:leading-[18px]";
    }
    return "app-focus inline-flex min-h-[44px] items-center gap-[8px] rounded-full border border-[#DC2626] bg-[#DC2626] px-[16px] py-[6px] text-[14px] leading-[20px] font-bold text-[#FFFFFF] shadow-sm transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] lg:min-h-[38px] lg:gap-1.5 lg:px-3.5 lg:text-[13px] lg:leading-[18px]";
  };

  return (
    <div className="room-s4-bg flex min-h-screen flex-col text-[#2D1D1B] selection:bg-[#D32F2F]/20 lg:h-dvh lg:max-h-dvh lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden">
      <PostLoginHeader
        currentPath="/salas"
        user={user}
        navigateTo={(path) => {
          if (status === "ready" && room) {
            cleanupSessionResources();
          }
          navigateTo(path);
        }}
        onBeforeLogout={cleanupSessionResources}
        onLogout={onLogout}
        rightAction={headerLeaveButton}
        headerClassName="border-[#EFE3DD] bg-[#FFFDFB]/95 backdrop-blur-[12px]"
        containerClassName="w-full max-w-none px-3 lg:h-[54px] lg:px-4"
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="flex w-full max-w-none flex-1 flex-col px-3 py-[20px] focus:outline-none lg:h-full lg:max-h-full lg:min-h-0 lg:overflow-hidden lg:px-4 lg:py-2.5"
      >
        {/* Regiones aria-live="polite" WCAG 2.2 AA: anuncian chat, presencia y estados AV sin mover el foco */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {chatLiveAnnouncement}
        </div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {statusLiveAnnouncement}
        </div>

        {status === "loading" && <RoomPageSkeleton />}

        {status === "not_found" && (
          <section
            aria-labelledby="room-not-found-heading"
            className="mx-auto mt-6 w-full max-w-xl rounded-[24px] border border-[#EFE3DD] bg-[#FFFDFB] p-8 text-center shadow-[0_10px_30px_rgba(74,42,34,0.06)] sm:p-12"
          >
            <div
              className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-[#FFF1EE] text-[#991B1B]"
              aria-hidden="true"
            >
              <Icon name="alertCircle" size={30} />
            </div>
            <h1
              id="room-not-found-heading"
              className="text-[20px] leading-[28px] font-extrabold tracking-[-0.025em] text-[#2D1D1B] sm:text-[24px] sm:leading-[32px]"
            >
              Sala no encontrada
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#70524F]">
              {errorMessage || "La sala indicada no existe o ha sido eliminada"}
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
            className="mx-auto mt-6 w-full max-w-xl rounded-[24px] border border-[#EFE3DD] bg-[#FFFDFB] p-6 shadow-[0_10px_30px_rgba(74,42,34,0.06)] sm:p-8"
          >
            <h1
              id="room-error-heading"
              className="mb-3 text-[20px] leading-[28px] font-extrabold tracking-[-0.025em] text-[#2D1D1B] sm:text-[24px] sm:leading-[32px]"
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
                onClick={() => void loadAndJoinRoom()}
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
          <div className="flex flex-1 min-h-0 flex-col gap-4 lg:h-full lg:max-h-full lg:gap-2.5 lg:overflow-hidden">
            {/* Encabezado compacto de sala: título h1, código, copiar y acciones de anfitrión (US-06, US-07, US-08) */}
            <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between lg:gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1 className="min-w-0 truncate text-[20px] leading-[28px] font-extrabold tracking-[-0.025em] text-[#2D1D1B] sm:text-[24px] sm:leading-[32px] lg:text-[20px] lg:leading-[26px]">
                  {room.name}
                </h1>
                <code className="rounded-lg border border-[#EFE3DD] bg-[#FFFDFB] px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide text-[#553B38]">
                  {room.id}
                </code>
                <span
                  role="status"
                  aria-live="polite"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] leading-[16.5px] font-bold ${connectionBadge.className}`}
                >
                  {connectionBadge.spinning ? (
                    <Spinner size="sm" tone="brand" />
                  ) : connectionStatus === "connected" ? (
                    <span
                      className="size-2 rounded-full bg-[#1F8A5B]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Icon name="wifiOff" size={12} />
                  )}
                  <span>{connectionBadge.label}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  aria-label={`Copiar ID de la sala ${room.name}: ${room.id}`}
                  className="app-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#EFE3DD] bg-[#FFFDFB] px-3 py-2 text-[14px] leading-[20px] font-bold text-[#2D1D1B] shadow-sm transition-colors hover:border-[#D6B9B1] hover:bg-[#FAF0EB] lg:min-h-[36px] lg:px-2.5 lg:py-1.5 lg:text-[13px] lg:leading-[18px]"
                >
                  <Icon name={copiedId ? "check" : "copy"} size={15} />
                  <span>{copiedId ? "¡Copiado!" : "Copiar ID"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyDirectLink()}
                  className="app-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#EFE3DD] bg-[#FFFDFB] px-3 py-2 text-[14px] leading-[20px] font-bold text-[#2D1D1B] shadow-sm transition-colors hover:border-[#D6B9B1] hover:bg-[#FAF0EB] lg:min-h-[36px] lg:px-2.5 lg:py-1.5 lg:text-[13px] lg:leading-[18px]"
                >
                  <Icon name={copiedLink ? "check" : "link"} size={15} />
                  <span>{copiedLink ? "¡Enlace copiado!" : "Enlace"}</span>
                </button>

                {isHost && (
                  <>
                    <button
                      ref={editBtnRef}
                      type="button"
                      onClick={() => setEditModalOpen(true)}
                      className="app-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#EFE3DD] bg-[#FFFDFB] px-3 py-2 text-[14px] leading-[20px] font-bold text-[#2D1D1B] shadow-sm transition-colors hover:border-[#D6B9B1] hover:bg-[#FAF0EB] lg:min-h-[36px] lg:px-2.5 lg:py-1.5 lg:text-[13px] lg:leading-[18px]"
                    >
                      <Icon name="edit" size={15} />
                      <span>Editar</span>
                    </button>
                    <button
                      ref={deleteBtnRef}
                      type="button"
                      onClick={() => {
                        setDeleteError("");
                        setDeleteModalOpen(true);
                      }}
                      className="app-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[#DC2626] bg-[#DC2626] px-3 py-2 text-[14px] leading-[20px] font-bold text-[#FFFFFF] shadow-sm transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] lg:min-h-[36px] lg:px-2.5 lg:py-1.5 lg:text-[13px] lg:leading-[18px]"
                    >
                      <Icon name="trash" size={15} />
                      <span>Eliminar</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {connectionStatus === "disconnected" && connectionDetail && (
              <Alert variant="error" compact className="shrink-0">
                {connectionDetail}
              </Alert>
            )}

            {/* Pestañas móviles (< lg): «En vivo (N)» y «Chat» (o «Chat (N)») */}
            <div
              role="tablist"
              aria-label="Secciones de la sala"
              className="grid shrink-0 grid-cols-2 gap-1.5 rounded-[16px] border border-[#EFE3DD] bg-[#FFFDFB] p-1.5 shadow-sm lg:hidden"
            >
              {(
                [
                  {
                    id: "live" as const,
                    label: `En vivo (${liveParticipants.length})`,
                  },
                  {
                    id: "chat" as const,
                    label:
                      unreadMobileChatCount > 0
                        ? `Chat (${unreadMobileChatCount})`
                        : "Chat",
                  },
                ] as const
              ).map((tab) => {
                const selected = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabButtonRefs.current[tab.id] = el;
                    }}
                    id={`room-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`room-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => {
                      setMobileTab(tab.id);
                      if (tab.id === "chat") {
                        setUnreadMobileChatCount(0);
                      }
                    }}
                    onKeyDown={(e) => handleMobileTabKeyDown(e, tab.id)}
                    className={`app-focus inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-3 py-2 text-[14px] leading-[20px] font-bold transition-colors ${
                      selected
                        ? "bg-[#231B1A] text-[#FFFFFF]"
                        : "bg-transparent text-[#553B38] hover:bg-[#F5EBE6]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Dos paneles desktop: video ocupa todo el ancho disponible y el chat mantiene un ancho fijo cómodo */}
            <div className="grid flex-1 min-h-0 gap-4 overflow-hidden lg:h-full lg:max-h-full lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-1 lg:gap-[16px] xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-[20px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
              {/* PANEL IZQUIERDO: Cuadrícula de video y controles AV (permanece montado con display:none en móvil) */}
              <section
                id="room-panel-live"
                aria-labelledby="live-heading"
                className={`${
                  mobileTab === "live" ? "flex" : "hidden"
                } min-h-[520px] flex-col overflow-hidden rounded-[24px] border border-[#EFE3DD] bg-[#FFFDFB] shadow-[0_10px_30px_rgba(74,42,34,0.06)] lg:flex lg:h-full lg:max-h-full lg:min-h-0`}
              >
                {/* Cabecera «En vivo» */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5 lg:py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full bg-[#1F8A5B]"
                      aria-hidden="true"
                    />
                    <h2
                      id="live-heading"
                      className="text-[14px] leading-[20px] font-bold text-[#176044]"
                    >
                      En vivo
                    </h2>
                    <span
                      className="text-[14px] leading-[20px] font-medium text-[#70524F]"
                      aria-label={`${totalParticipants} ${
                        totalParticipants === 1
                          ? "participante conectado"
                          : "participantes conectados"
                      }`}
                    >
                      · {totalParticipants}{" "}
                      {totalParticipants === 1 ? "persona" : "personas"}
                    </span>
                  </div>

                  {hasSyncedPresence && totalParticipants === 1 && (
                    <p className="text-[12px] leading-[16.5px] font-medium text-[#70524F]">
                      Eres la primera persona en llegar a esta sala.
                    </p>
                  )}
                </div>

                {/* Área interior de cuadrícula estilo Google Meet / Discord (#F8EEE8, rounded 16px) */}
                <div className="relative mx-3 flex flex-1 min-h-0 flex-col overflow-hidden rounded-[16px] bg-[#F8EEE8] sm:mx-4 lg:h-full lg:max-h-full">
                  {!hasSyncedPresence && connectionStatus === "connecting" ? (
                    <div className="flex h-full w-full flex-1 min-h-0 p-3 lg:absolute lg:inset-0">
                      <VideoGridSkeleton />
                    </div>
                  ) : (
                    <ul
                      role="list"
                      aria-label="Participantes en la sala"
                      className={`chat-scroll-warm grid w-full h-full flex-1 min-h-0 gap-3 p-3 items-stretch justify-items-stretch content-stretch lg:absolute lg:inset-0 ${videoGridClasses}`}
                    >
                      {liveParticipants.map((participant) => (
                        <ParticipantVideoCard
                          key={participant.socketId}
                          participant={participant}
                          videoStream={
                            participant.isSelf
                              ? roomAv.localVideoStream
                              : roomAv.remotePeers[participant.socketId]
                                  ?.videoStream || null
                          }
                          audioStream={
                            participant.isSelf
                              ? roomAv.localAudioStream
                              : roomAv.remotePeers[participant.socketId]
                                  ?.audioStream || null
                          }
                          connectionStatus={
                            participant.isSelf
                              ? undefined
                              : roomAv.remotePeers[participant.socketId]
                                  ?.connectionStatus || "connecting"
                          }
                          remoteVolume={remoteVolume}
                          remoteAudioMuted={remoteAudioMuted}
                          compact={totalParticipants >= 5}
                        />
                      ))}
                    </ul>
                  )}
                </div>

                {/* Barra de controles AV + estados de permisos + control de sonido remoto (S4-C09) */}
                <div className="mt-2 shrink-0 border-t border-[#EFE3DD] bg-[#FFFDFB] px-4 py-3 sm:px-5 lg:py-2.5">
                  {roomAv.pendingNotice && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="mb-3 flex items-center gap-2.5 rounded-xl bg-[#E9F7EE] px-3.5 py-2.5 text-[13px] leading-[18px] font-medium text-[#176044]"
                    >
                      <span className="room-av-spinner" aria-hidden="true" />
                      <span>{roomAv.pendingNotice}</span>
                    </div>
                  )}

                  {roomAv.mediaError && (
                    <div
                      role="alert"
                      className="mb-3 flex items-start justify-between gap-2.5 rounded-xl border border-[#E6B6AD] bg-[#FFF1EE] px-3.5 py-2.5 text-[13px] leading-[18px] font-medium text-[#991B1B]"
                    >
                      <span>{roomAv.mediaError}</span>
                      <button
                        type="button"
                        onClick={roomAv.clearMediaError}
                        aria-label="Cerrar mensaje de permisos"
                        className="app-focus grid size-7 shrink-0 place-items-center rounded-lg text-[#991B1B] transition-colors hover:bg-[#FFE9E2]"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div
                      role="group"
                      aria-label="Controles de micrófono y cámara"
                      className="flex flex-wrap items-center gap-2.5"
                    >
                      <button
                        type="button"
                        aria-pressed={roomAv.devices.audio}
                        aria-busy={roomAv.pending.audio}
                        disabled={roomAv.pending.audio}
                        title={
                          roomAv.devices.audio
                            ? "Silenciar micrófono"
                            : "Activar micrófono"
                        }
                        onClick={() => void roomAv.toggleDevice("audio")}
                        className={avButtonClass("audio")}
                      >
                        {roomAv.pending.audio ? (
                          <span
                            className="room-av-spinner"
                            aria-hidden="true"
                          />
                        ) : (
                          <RoomDeviceIcon
                            kind="audio"
                            enabled={roomAv.devices.audio}
                          />
                        )}
                        <span>
                          {roomAv.pending.audio
                            ? "Activando micrófono…"
                            : roomAv.devices.audio
                              ? "Micrófono activo"
                              : "Micrófono apagado"}
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={roomAv.devices.video}
                        aria-busy={roomAv.pending.video}
                        disabled={roomAv.pending.video}
                        title={
                          roomAv.devices.video
                            ? "Apagar cámara"
                            : "Encender cámara"
                        }
                        onClick={() => void roomAv.toggleDevice("video")}
                        className={avButtonClass("video")}
                      >
                        {roomAv.pending.video ? (
                          <span
                            className="room-av-spinner"
                            aria-hidden="true"
                          />
                        ) : (
                          <RoomDeviceIcon
                            kind="video"
                            enabled={roomAv.devices.video}
                          />
                        )}
                        <span>
                          {roomAv.pending.video
                            ? "Activando cámara…"
                            : roomAv.devices.video
                              ? "Cámara activa"
                              : "Cámara apagada"}
                        </span>
                      </button>
                    </div>

                    {/* Control accesible para bajar o silenciar el audio de los demás (WCAG S4-C09) */}
                    <div
                      role="group"
                      aria-label="Audio de los demás participantes"
                      className="flex flex-wrap items-center gap-2"
                    >
                      <button
                        type="button"
                        aria-pressed={remoteAudioMuted}
                        title={
                          remoteAudioMuted
                            ? "Activar sonido de los demás participantes"
                            : "Silenciar el sonido de los demás participantes"
                        }
                        onClick={handleToggleRemoteAudioMute}
                        className={`app-focus inline-flex min-h-[44px] items-center gap-[6px] rounded-full border px-[14px] py-[6px] text-[13px] leading-[18px] font-bold transition-colors lg:min-h-[38px] lg:px-3 ${
                          remoteAudioMuted
                            ? "border-[#DC2626] bg-[#DC2626] text-[#FFFFFF] shadow-sm hover:border-[#B91C1C] hover:bg-[#B91C1C]"
                            : "border-[#CBB1A9] bg-[#FFFFFF] text-[#2D1D1B] hover:bg-[#FAF0EB]"
                        }`}
                      >
                        <Icon
                          name={remoteAudioMuted ? "volumeX" : "volume2"}
                          size={16}
                        />
                        <span>
                          {remoteAudioMuted
                            ? "Sonido silenciado"
                            : "Silenciar sala"}
                        </span>
                      </button>

                      <label className="flex min-h-[44px] items-center gap-2 rounded-full border border-[#EFE3DD] bg-[#FAF4EE] px-3 lg:min-h-[38px] lg:px-2.5">
                        <span className="sr-only">
                          Volumen del audio de los demás participantes
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={
                            remoteAudioMuted
                              ? 0
                              : Math.round(remoteVolume * 100)
                          }
                          aria-label="Volumen del audio de los demás participantes"
                          aria-valuetext={
                            remoteAudioMuted
                              ? "Silenciado, 0 por ciento"
                              : `${Math.round(remoteVolume * 100)} por ciento`
                          }
                          onChange={(e) => {
                            const nextPct = Number(e.target.value);
                            setRemoteVolume(nextPct / 100);
                            if (nextPct === 0) {
                              setRemoteAudioMuted(true);
                            } else if (remoteAudioMuted) {
                              setRemoteAudioMuted(false);
                            }
                          }}
                          className="h-2 w-20 cursor-pointer accent-[#134E4A] lg:w-16 xl:w-20"
                        />
                        <span
                          aria-hidden="true"
                          className="w-8 text-right font-mono text-[12px] font-bold text-[#553B38]"
                        >
                          {remoteAudioMuted
                            ? "0%"
                            : `${Math.round(remoteVolume * 100)}%`}
                        </span>
                      </label>
                    </div>
                  </div>

                  <p className="mt-1.5 text-[11px] leading-[15px] font-medium text-[#70524F]">
                    Audio y video en tiempo real entre participantes de esta
                    sala.
                  </p>
                </div>
              </section>

              {/* PANEL DERECHO: Chat de la sala (#FFFFFF, borde #EFE3DD, rounded 24px, permanece montado en móvil) */}
              <section
                id="room-panel-chat"
                aria-labelledby="chat-heading"
                className={`${
                  mobileTab === "chat" ? "flex" : "hidden"
                } h-[calc(100dvh-230px)] min-h-[500px] flex-col overflow-hidden rounded-[24px] border border-[#EFE3DD] bg-[#FFFFFF] shadow-[0_10px_30px_rgba(74,42,34,0.06)] lg:flex lg:h-full lg:max-h-full lg:min-h-0`}
              >
                {/* Encabezado del chat */}
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#EFE3DD] px-4 py-3 sm:px-5 lg:py-2.5">
                  <div className="min-w-0">
                    <h2
                      id="chat-heading"
                      className="truncate text-[16px] leading-[24px] font-extrabold tracking-[-0.025em] text-[#2D1D1B] sm:text-[18px] sm:leading-[26px]"
                    >
                      Chat de la sala
                    </h2>
                    <p className="truncate text-[12px] leading-[16.5px] font-medium text-[#70524F]">
                      Historial guardado en la nube
                    </p>
                  </div>
                </div>

                {/* Banner de mensajes fijados */}
                {pinnedMessage && !pinnedBannerDismissed && (
                  <div
                    role="region"
                    aria-label="Mensajes fijados"
                    className="flex shrink-0 items-start justify-between gap-3 border-b border-[#EFE3DD] bg-[#FAF4EE] px-4 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#2D1D1B]">
                        <Icon
                          name="pin"
                          size={13}
                          className="text-[#70524F]"
                        />
                        <span>Mensaje fijado</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs font-medium text-[#553B38]">
                        {pinnedMessage.senderUsername ? (
                          <strong className="font-bold text-[#2D1D1B]">
                            @{pinnedMessage.senderUsername}:{" "}
                          </strong>
                        ) : null}
                        {pinnedMessage.content}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => handlePinMessage(null)}
                          aria-label="Desfijar mensaje para toda la sala"
                          className="app-focus rounded-lg px-2 py-1 text-[11px] font-bold text-[#991B1B] transition hover:bg-white/80"
                        >
                          Desfijar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPinnedBannerDismissed(true)}
                        aria-label="Ocultar barra de mensajes fijados"
                        className="app-focus grid size-7 place-items-center rounded-lg text-[#70524F] transition hover:bg-white/80 hover:text-[#2D1D1B]"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Área scrollable de mensajes (scroll aislado con absolute inset-0 para nunca estirar el panel) */}
                <div className="relative flex flex-1 min-h-0 max-h-full flex-col overflow-hidden bg-[#FFFDFB]">
                  <div
                    ref={chatScrollRef}
                    onScroll={handleChatScroll}
                    tabIndex={0}
                    aria-label="Historial de mensajes del chat"
                    className="app-focus chat-scroll-warm absolute inset-0 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5"
                  >
                    {messagesStatus === "ready" && hasMoreMessages && (
                      <div className="mb-4 flex justify-center">
                        <Button
                          type="button"
                          variant="secondary"
                          loading={loadingOlder}
                          loadingText="Cargando anteriores…"
                          onClick={() => void handleLoadOlderMessages()}
                          className="min-h-9 rounded-full border-[#EFE3DD] bg-[#FFFFFF] px-4 text-xs shadow-sm"
                        >
                          <Icon name="refresh" size={13} />
                          Cargar mensajes anteriores
                        </Button>
                      </div>
                    )}

                    {messagesStatus === "loading" && <ChatHistorySkeleton />}

                    {messagesStatus === "error" && (
                      <div className="py-6">
                        <Alert variant="error">
                          <div className="flex flex-col gap-3">
                            <span>
                              {messagesError ||
                                "No se pudo cargar el historial del chat."}
                            </span>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() =>
                                void loadInitialMessages(room.id, false)
                              }
                              className="min-h-10 self-start px-3.5 text-xs"
                            >
                              <Icon name="refresh" size={14} />
                              Reintentar
                            </Button>
                          </div>
                        </Alert>
                      </div>
                    )}

                    {messagesStatus === "ready" && messages.length === 0 && (
                      <div className="flex h-full flex-col items-center justify-center px-2 py-6">
                        <div className="w-full rounded-[16px] border border-[#EFE3DD] bg-[#FFFFFF] p-5 text-center shadow-sm">
                          <div
                            className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-[#F8EEE8] text-[#991B1B]"
                            aria-hidden="true"
                          >
                            <Icon name="messageSquare" size={22} />
                          </div>
                          <p className="text-[14px] leading-[20px] font-extrabold text-[#2D1D1B]">
                            Aún no hay mensajes en esta sala. ¡Comienza la
                            conversación!
                          </p>
                          <p className="mt-1.5 text-[12px] leading-[17px] text-[#70524F]">
                            Comparte apuntes o elige un saludo rápido:
                          </p>
                          <div
                            className="mt-3.5 flex flex-wrap items-center justify-center gap-2"
                            role="group"
                            aria-label="Saludos rápidos para el chat"
                          >
                            {QUICK_GREETING_CHIPS.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => handleQuickGreetingClick(chip)}
                                className="app-focus inline-flex min-h-9 items-center rounded-full border border-[#EFE3DD] bg-[#FAF4EE] px-3 py-1.5 text-xs font-bold text-[#2D1D1B] transition-colors hover:border-[#D6B9B1] hover:bg-[#F5EBE6]"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {messages.length > 0 && (
                      <ol
                        aria-label="Mensajes del chat"
                        className="w-full space-y-3"
                      >
                        {messages.map((msg) => {
                          const currentUid = user.uid.trim();
                          const messageSenderId =
                            typeof msg.senderId === "string"
                              ? msg.senderId.trim()
                              : "";
                          const isOwn = Boolean(
                            currentUid &&
                              messageSenderId &&
                              messageSenderId === currentUid
                          );
                          const msgMember = messageSenderId
                            ? knownMembersByUid.get(messageSenderId)
                            : undefined;
                          const senderIsHost = Boolean(
                            messageSenderId && messageSenderId === room.hostId
                          );
                          const authorPrimary = isOwn
                            ? userFullName
                            : msg.authorDeleted
                              ? "Usuario eliminado"
                              : msgMember?.fullName ||
                                resolveMessageAuthor(msg);
                          const timeFormatted = formatMessageTime(
                            msg.createdAt
                          );
                          const isPinned = pinnedMessage?.id === msg.id;

                          const avatarNode = (
                            <span
                              className={`grid size-8 shrink-0 overflow-hidden place-items-center rounded-full text-[11px] font-extrabold shadow-sm ${
                                isOwn
                                  ? "bg-[#134E4A] text-[#FFFFFF]"
                                  : "bg-[#F5EBE6] text-[#553B38]"
                              }`}
                              aria-hidden="true"
                            >
                              <AvatarBadgeContent
                                avatar={
                                  isOwn
                                    ? msg.senderAvatar || user.avatar
                                    : msg.senderAvatar || msgMember?.avatar
                                }
                                fallback={getInitials(authorPrimary)}
                              />
                            </span>
                          );

                          const bubbleNode = (
                            <article
                              className={`group relative max-w-[84%] rounded-2xl px-3.5 py-2.5 ${
                                isOwn
                                  ? "rounded-br-sm bg-[#231B1A] text-[#FFFFFF] shadow-sm"
                                  : "rounded-bl-sm border border-[#EFE3DD] bg-[#FFFFFF] text-[#2D1D1B] shadow-sm"
                              }`}
                            >
                              <header className="mb-1 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5">
                                <span
                                  className={`inline-flex flex-wrap items-center gap-1.5 text-xs ${
                                    isOwn
                                      ? "font-bold text-[#FFFFFF]"
                                      : "font-extrabold text-[#2D1D1B]"
                                  }`}
                                >
                                  <span>{authorPrimary}</span>
                                  {isOwn ? (
                                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-[#FFFFFF]">
                                      Tú
                                    </span>
                                  ) : senderIsHost ? (
                                    <span className="rounded bg-[#F5EBE6] px-1.5 py-0.5 text-[10px] font-bold text-[#553B38]">
                                      Anfitrión
                                    </span>
                                  ) : null}
                                </span>

                                <div className="flex items-center gap-1">
                                  <time
                                    dateTime={msg.createdAt}
                                    className={`font-mono text-[11px] font-semibold ${
                                      isOwn
                                        ? "text-[#F5EBE6]"
                                        : "text-[#70524F]"
                                    }`}
                                  >
                                    {timeFormatted}
                                  </time>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePinMessage(isPinned ? null : msg)
                                    }
                                    aria-label={
                                      isPinned
                                        ? "Quitar mensaje fijado"
                                        : `Fijar mensaje de ${authorPrimary}`
                                    }
                                    title={
                                      isPinned ? "Desfijar" : "Fijar mensaje"
                                    }
                                    className={`app-focus grid size-6 place-items-center rounded-md opacity-0 transition focus:opacity-100 group-hover:opacity-100 ${
                                      isPinned ? "opacity-100" : ""
                                    } ${
                                      isOwn
                                        ? "text-[#F5EBE6] hover:bg-white/15"
                                        : "text-[#70524F] hover:bg-[#FAF4EE] hover:text-[#2D1D1B]"
                                    }`}
                                  >
                                    <Icon name="pin" size={12} />
                                  </button>
                                </div>
                              </header>

                              <p
                                className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${
                                  isOwn
                                    ? "font-medium text-[#FFFFFF]"
                                    : "text-[#2D1D1B]"
                                }`}
                              >
                                {msg.content}
                              </p>
                            </article>
                          );

                          return (
                            <li
                              key={msg.id}
                              className={`animate-message-in flex w-full items-end gap-2 ${
                                isOwn ? "justify-end" : "justify-start"
                              }`}
                            >
                              {isOwn ? (
                                <>
                                  {bubbleNode}
                                  {avatarNode}
                                </>
                              ) : (
                                <>
                                  {avatarNode}
                                  {bubbleNode}
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    {typingNames.length > 0 && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#70524F]"
                      >
                        <span
                          className="inline-block size-2 rounded-full bg-[#1F8A5B]"
                          aria-hidden="true"
                        />
                        <span>
                          {typingNames.length === 1
                            ? `${typingNames[0]} está escribiendo…`
                            : `${typingNames.slice(0, 2).join(" y ")} están escribiendo…`}
                        </span>
                      </p>
                    )}
                  </div>

                  {unreadBelowCount > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
                      <button
                        type="button"
                        onClick={() => scrollChatToBottom(true)}
                        className="app-focus pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#CBB1A9] bg-[#FFFFFF] px-4 py-1.5 text-xs font-bold text-[#2D1D1B] shadow-md transition-colors hover:bg-[#FAF0EB]"
                      >
                        <Icon name="arrowDown" size={14} />
                        <span>
                          Mensajes nuevos
                          {unreadBelowCount > 1 ? ` (${unreadBelowCount})` : ""}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Área de redacción de mensajes */}
                <div className="shrink-0 border-t border-[#EFE3DD] bg-[#FFFFFF] px-4 pb-3 pt-2.5">
                  {chatInputError && (
                    <Alert
                      variant="error"
                      compact
                      onDismiss={() => setChatInputError("")}
                      className="mb-2.5"
                    >
                      {chatInputError}
                    </Alert>
                  )}

                  {resourcePopoverOpen && (
                    <form
                      onSubmit={handleInsertResource}
                      className="mb-2.5 rounded-2xl border border-[#EFE3DD] bg-[#FAF4EE] p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#2D1D1B]">
                          Añadir recurso al mensaje
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setResourcePopoverOpen(false);
                            setResourceError("");
                          }}
                          aria-label="Cerrar panel de recurso"
                          className="app-focus grid size-7 place-items-center rounded-md text-[#70524F] hover:bg-[#FFFFFF]"
                        >
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                      <div className="grid gap-2">
                        <input
                          type="text"
                          value={resourceTitle}
                          onChange={(e) => setResourceTitle(e.target.value)}
                          placeholder="Título (ej. Taller PDF)"
                          aria-label="Título del recurso"
                          className="app-focus h-9 rounded-lg border border-[#CBB1A9] bg-[#FFFFFF] px-2.5 text-xs text-[#2D1D1B] placeholder:text-[#70524F]"
                        />
                        <input
                          type="url"
                          value={resourceUrl}
                          onChange={(e) => {
                            setResourceUrl(e.target.value);
                            if (resourceError) setResourceError("");
                          }}
                          placeholder="https://..."
                          aria-label="Enlace del recurso"
                          className="app-focus h-9 rounded-lg border border-[#CBB1A9] bg-[#FFFFFF] px-2.5 text-xs text-[#2D1D1B] placeholder:text-[#70524F]"
                        />
                      </div>
                      {resourceError && (
                        <p className="mt-1.5 text-xs font-semibold text-[#991B1B]">
                          {resourceError}
                        </p>
                      )}
                      <div className="mt-2 flex justify-end">
                        <button
                          type="submit"
                          className="app-focus rounded-lg bg-[#231B1A] px-3 py-1.5 text-xs font-bold text-[#FFFFFF] hover:bg-[#402B29]"
                        >
                          Insertar enlace
                        </button>
                      </div>
                    </form>
                  )}

                  {emojiPickerOpen && (
                    <div
                      role="group"
                      aria-label="Insertar emoji rápido"
                      className="mb-2.5 flex flex-wrap items-center justify-between gap-1 rounded-2xl border border-[#EFE3DD] bg-[#FAF4EE] px-2.5 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-0.5">
                        {STUDY_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              insertIntoDraft(emoji);
                              setEmojiPickerOpen(false);
                            }}
                            aria-label={`Insertar ${emoji}`}
                            className="app-focus grid size-8 place-items-center rounded-lg text-base transition hover:bg-[#FFFFFF]"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setEmojiPickerOpen(false)}
                        aria-label="Cerrar selector de emojis"
                        className="app-focus grid size-7 place-items-center rounded-md text-[#70524F] hover:bg-[#FFFFFF]"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleChatFormSubmit}>
                    <div className="rounded-xl border border-[#CBB1A9] bg-[#FFFFFF] transition-colors focus-within:border-[#2D1D1B]">
                      <label htmlFor="chat-message-input" className="sr-only">
                        Escribe un mensaje para el grupo
                      </label>
                      <textarea
                        ref={chatInputRef}
                        id="chat-message-input"
                        name="message"
                        rows={2}
                        maxLength={MAX_MESSAGE_LENGTH}
                        value={draftMessage}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setDraftMessage(nextVal);
                          if (chatInputError) setChatInputError("");
                          notifyTypingActivity(Boolean(nextVal.trim()));
                        }}
                        onKeyDown={handleChatKeyDown}
                        placeholder="Escribe un mensaje para el grupo…"
                        aria-describedby="chat-input-hint"
                        disabled={sendingMessage}
                        className="app-focus block max-h-28 min-h-[44px] w-full resize-none rounded-[11px] border-0 bg-transparent px-3 py-2 text-sm text-[#2D1D1B] placeholder:text-[#70524F]"
                      />
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setResourcePopoverOpen((open) => !open);
                            setEmojiPickerOpen(false);
                          }}
                          aria-expanded={resourcePopoverOpen}
                          aria-label="Añadir recurso al mensaje"
                          title="Añadir recurso"
                          className="app-focus inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#EFE3DD] bg-[#FAF4EE] px-2.5 py-1.5 text-xs font-bold text-[#2D1D1B] transition-colors hover:border-[#D6B9B1] hover:bg-[#F5EBE6]"
                        >
                          <Icon name="link" size={14} />
                          <span className="hidden xl:inline">Recurso</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEmojiPickerOpen((open) => !open);
                            setResourcePopoverOpen(false);
                          }}
                          aria-expanded={emojiPickerOpen}
                          aria-label="Insertar emoji"
                          title="Insertar emoji"
                          className="app-focus grid size-[40px] place-items-center rounded-lg border border-[#EFE3DD] bg-[#FAF4EE] text-[#2D1D1B] transition-colors hover:border-[#D6B9B1] hover:bg-[#F5EBE6]"
                        >
                          <Icon name="smile" size={16} />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#70524F]">
                          {draftMessage.trim().length}/{MAX_MESSAGE_LENGTH}
                        </span>
                        {/* Botón Enviar mensaje: texto habilitado estrictamente blanco (#FFFFFF), nunca #2D1D1B */}
                        <button
                          type="submit"
                          disabled={sendDisabled}
                          aria-busy={sendingMessage || undefined}
                          className={`app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] border px-4 py-2 text-[14px] leading-[20px] font-bold transition-colors lg:min-h-[40px] ${
                            sendDisabled
                              ? "cursor-not-allowed border-[#EFE3DD] bg-[#EFE3DD] text-[#553B38]"
                              : "border-[#DC2626] bg-[#DC2626] text-[#FFFFFF] shadow-sm hover:border-[#B91C1C] hover:bg-[#B91C1C]"
                          }`}
                        >
                          {sendingMessage ? (
                            <>
                              <span
                                className="room-av-spinner"
                                aria-hidden="true"
                              />
                              <span>Enviando…</span>
                            </>
                          ) : (
                            <>
                              <Icon name="send" size={14} />
                              <span>Enviar mensaje</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p
                      id="chat-input-hint"
                      className="mt-1.5 text-[11px] font-medium text-[#70524F]"
                    >
                      Enter para enviar · Shift+Enter para nueva línea
                    </p>
                  </form>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Modales de anfitrión (US-07) */}
      {isHost && room && (
        <>
          <EditRoomModal
            open={editModalOpen}
            room={room}
            token={token}
            returnFocusToRef={editBtnRef}
            onClose={() => setEditModalOpen(false)}
            onRoomUpdated={handleRoomEdited}
            onSessionExpired={onSessionExpired}
          />

          <ConfirmModal
            open={deleteModalOpen}
            title="¿Eliminar esta sala de estudio?"
            description={
              <div className="space-y-2.5">
                <p>
                  Estás a punto de eliminar definitivamente{" "}
                  <strong className="font-extrabold text-[#2D1D1B]">
                    {room.name}
                  </strong>{" "}
                  (
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-bold text-[#2D1D1B]">
                    {room.id}
                  </code>
                  ).
                </p>
                {otherConnectedCount > 0 && (
                  <Alert variant="error" compact>
                    Atención: hay{" "}
                    <strong>
                      {otherConnectedCount}{" "}
                      {otherConnectedCount === 1
                        ? "participante conectado"
                        : "participantes conectados"}
                    </strong>{" "}
                    en esta sala ahora mismo. Al confirmar, recibirán un aviso
                    inmediato y serán redirigidos al panel principal.
                  </Alert>
                )}
                <p>
                  Se borrarán todos los mensajes guardados en el historial. Esta
                  acción no se puede deshacer.
                </p>
              </div>
            }
            confirmLabel="Eliminar sala"
            cancelLabel="Cancelar"
            destructive
            loading={deletingRoom}
            loadingText="Eliminando sala..."
            error={deleteError}
            returnFocusToRef={deleteBtnRef}
            onCancel={() => {
              if (!deletingRoom) {
                setDeleteModalOpen(false);
                setDeleteError("");
              }
            }}
            onConfirm={() => void handleConfirmDeleteRoom()}
          />
        </>
      )}

      <Toast
        message={toastMessage}
        variant={toastVariant}
        onDismiss={() => setToastMessage("")}
      />

      <footer className="border-t border-[#EFE3DD] py-3 text-center text-xs font-medium text-[#70524F] lg:hidden">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA
      </footer>
    </div>
  );
}
