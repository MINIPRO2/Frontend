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
import { UserProfile } from "../types/auth";
import {
  ChatMessage,
  PinnedMessage,
  Room,
  RoomMemberProfile,
  RoomParticipant,
} from "../types/room";
import { copyTextToClipboard } from "../utils/clipboard";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { EditRoomModal } from "../components/rooms/EditRoomModal";
import { Alert, AlertVariant } from "../components/ui/Alert";
import { AvatarBadgeContent } from "../components/ui/AvatarBadge";
import { Button } from "../components/ui/Button";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { Toast, ToastVariant } from "../components/ui/Toast";

type RoomLoadStatus = "loading" | "ready" | "not_found" | "error";
type MessagesLoadStatus = "idle" | "loading" | "ready" | "error";
type MobileSectionTab = "chat" | "participants" | "actions";

interface UnifiedRoomMember {
  uid: string;
  fullName: string;
  username: string | null;
  avatar: string | null;
  isHost: boolean;
  isSelf: boolean;
  isOnline: boolean;
  isTyping: boolean;
}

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

function formatElapsedTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    const remMins = mins % 60;
    return `${String(hrs).padStart(2, "0")}:${String(remMins).padStart(
      2,
      "0"
    )}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatCreatedLabel(isoDate?: string): string {
  if (!isoDate) return "";
  try {
    const date = new Date(isoDate);
    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isToday) {
      const timeStr = new Intl.DateTimeFormat("es-CO", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
      return `Hoy, ${timeStr}`;
    }

    return new Intl.DateTimeFormat("es-CO", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}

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

function deduplicateParticipantsByUid(
  list: RoomParticipant[]
): RoomParticipant[] {
  const byUid = new Map<string, RoomParticipant>();
  for (const participant of list) {
    if (!participant?.uid) continue;
    byUid.set(participant.uid, participant);
  }
  return Array.from(byUid.values());
}

function StudyPairIllustration() {
  return (
    <svg
      width="84"
      height="58"
      viewBox="0 0 84 58"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <rect x="6" y="42" width="72" height="10" rx="5" fill="#F2E2D7" />
      {/* Estudiante 1 */}
      <circle cx="28" cy="18" r="8" fill="#D98B73" />
      <path
        d="M20 17C20 12 24 9 28 9C32 9 36 12 36 17C34 14 23 14 20 17Z"
        fill="#2D1D1B"
      />
      <path
        d="M17 42C17 33 21.5 28 28 28C34.5 28 39 33 39 42H17Z"
        fill="#D32F2F"
      />
      {/* Estudiante 2 */}
      <circle cx="56" cy="19" r="7.5" fill="#E3A189" />
      <path
        d="M48.5 18C48.5 13 52 10 56 10C60 10 63.5 13 63.5 18C61.5 15 50.5 15 48.5 18Z"
        fill="#3F2B27"
      />
      <path
        d="M46 42C46 33.5 50 29 56 29C62 29 66 33.5 66 42H46Z"
        fill="#14533C"
      />
      {/* Cuaderno / Laptop */}
      <rect
        x="34"
        y="34"
        width="17"
        height="11"
        rx="2.5"
        fill="#FFFDFB"
        stroke="#2D1D1B"
        strokeWidth="1.5"
      />
      <path
        d="M38 38H47M38 41.5H44"
        stroke="#D32F2F"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RoomPageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando sala de estudio"
      className="grid animate-pulse gap-5 lg:grid-cols-12"
    >
      <span className="sr-only">Cargando los detalles de la sala...</span>
      <div
        aria-hidden="true"
        className="h-[580px] rounded-[22px] border border-[#EAE0D8] bg-white p-6 lg:col-span-3"
      />
      <div
        aria-hidden="true"
        className="h-[580px] rounded-[22px] border border-[#EAE0D8] bg-white p-6 lg:col-span-6"
      />
      <div
        aria-hidden="true"
        className="h-[580px] rounded-[22px] border border-[#EAE0D8] bg-white p-6 lg:col-span-3"
      />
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
          <div className="w-3/4 max-w-xs space-y-2 rounded-2xl border border-[#EAE0D8] bg-white p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="h-3.5 w-24 rounded bg-[#EFE5DE]" />
              <div className="h-3 w-10 rounded bg-[#F5EDE7]" />
            </div>
            <div className="h-4 w-full rounded bg-[#F2E9E2]" />
            <div className="h-4 w-2/3 rounded bg-[#F7F1EC]" />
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

  // Temporizador de sesión (como en el encabezado del diseño)
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Estado de Socket.IO, miembros conocidos (online + desconectados) y escritura
  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>("connecting");
  const [connectionDetail, setConnectionDetail] = useState("");
  const [onlineParticipants, setOnlineParticipants] = useState<
    RoomParticipant[]
  >([]);
  const [knownMembers, setKnownMembers] = useState<RoomMemberProfile[]>([]);
  const [hasSyncedPresence, setHasSyncedPresence] = useState(false);
  const [typingUids, setTypingUids] = useState<Record<string, string>>({});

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

  // Herramientas de la barra del compositor (emojis y añadir recurso)
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [resourcePopoverOpen, setResourcePopoverOpen] = useState(false);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [resourceError, setResourceError] = useState("");

  // Pestaña activa en móvil (< lg)
  const [mobileTab, setMobileTab] = useState<MobileSectionTab>("chat");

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
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const deleteBtnRef = useRef<HTMLButtonElement>(null);
  const tabButtonRefs = useRef<
    Record<MobileSectionTab, HTMLButtonElement | null>
  >({
    chat: null,
    participants: null,
    actions: null,
  });

  const isAtBottomRef = useRef(true);
  const mobileTabRef = useRef<MobileSectionTab>("chat");
  mobileTabRef.current = mobileTab;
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
    if (user.username?.trim()) return user.username.trim();
    return userFullName;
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

  // Cronómetro de sesión en vivo
  useEffect(() => {
    if (status !== "ready" || !room?.id) return;
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status, room?.id]);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      setToastVariant(variant);
      setToastMessage(message);
    },
    []
  );

  // Anuncio aria-live="polite" para mensajes nuevos sin robar el foco (S3-C09)
  const announceChatPolite = useCallback((text: string) => {
    setChatLiveAnnouncement("");
    window.requestAnimationFrame(() => {
      if (mountedRef.current) {
        setChatLiveAnnouncement(text);
      }
    });
  }, []);

  // Anuncio aria-live="polite" para presencia y estado de la sala sin robar el foco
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
      document.title = `Chat de ${room.name} | StudyRoom`;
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
  const roomHostIdRef = useRef<string>("");
  roomHostIdRef.current = room?.hostId || "";

  useEffect(() => {
    if (!canonicalRoomId) return;
    setMessages([]);
    setHasMoreMessages(false);
    setUnreadBelowCount(0);
    setUnreadMobileChatCount(0);
    isAtBottomRef.current = true;
    void loadInitialMessages(canonicalRoomId, false);
  }, [canonicalRoomId, loadInitialMessages]);

  // 4. Conexión Socket.IO con reconexión automática, presencia, typing y mensajes fijados
  useEffect(() => {
    if (!canonicalRoomId) return;

    setOnlineParticipants([]);
    setHasSyncedPresence(false);
    setTypingUids({});

    const client = createRoomRealtimeClient({
      token: tokenRef.current,
      roomId: canonicalRoomId,
      displayName: userDisplayNameRef.current,
      callbacks: {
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
            ? deduplicateParticipantsByUid(payload.participants)
            : [];
          setOnlineParticipants(nextOnline);
          setHasSyncedPresence(true);

          // Asegura que todos los participantes conectados queden registrados en la lista persistente de miembros
          for (const p of nextOnline) {
            upsertKnownMember({
              uid: p.uid,
              fullName: p.name || p.displayName,
              username: p.username,
              avatar: p.avatar || p.picture,
              isHost: p.uid === roomHostIdRef.current,
            });
          }
        },
        onUserJoined: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          upsertKnownMember({
            uid: payload.uid,
            fullName: payload.name || payload.displayName,
            username: payload.username,
            avatar: payload.avatar || payload.picture,
            isHost: payload.uid === roomHostIdRef.current,
          });
          if (payload.uid === user.uid) return;
          announceStatusPolite(`${payload.displayName} se unió a la sala.`);
        },
        onUserLeft: (payload) => {
          if (!mountedRef.current) return;
          if (payload.roomId.trim() !== canonicalRoomId.trim()) return;
          setOnlineParticipants((prev) =>
            prev.filter((p) => p.socketId !== payload.socketId)
          );
          setTypingUids((prev) => {
            if (!(payload.uid in prev)) return prev;
            const next = { ...prev };
            delete next[payload.uid];
            return next;
          });
          if (payload.uid === user.uid) return;
          announceStatusPolite(`${payload.displayName} se desconectó de la sala.`);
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

          // WCAG 2.2 AA (S3-C09): orden exacto autor, hora y texto sin mover el foco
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
            window.requestAnimationFrame(() => {
              if (mountedRef.current) {
                scrollChatToBottom(true);
              }
            });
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
          realtimeClientRef.current?.disconnect();
          realtimeClientRef.current = null;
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

    return () => {
      client.disconnect();
      if (realtimeClientRef.current === client) {
        realtimeClientRef.current = null;
      }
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

  // 5. Cargar mensajes anteriores (US-11 paginación con cursor `before`)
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

  // 6. Enviar mensaje en tiempo real (Enter envía, Shift+Enter nueva línea, bloquea vacíos)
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
            chatInputRef.current?.focus();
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
      const next = prev ? `${prev}${prev.endsWith(" ") ? "" : " "}${snippet}` : snippet;
      return next.slice(0, MAX_MESSAGE_LENGTH);
    });
    if (chatInputError) setChatInputError("");
    notifyTypingActivity(true);
    window.requestAnimationFrame(() => {
      const input = chatInputRef.current;
      if (input) {
        input.focus();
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
        input.focus();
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

  // 7. Salir de la sala (emite leave-room y navega a /dashboard)
  const handleLeaveRoom = () => {
    notifyTypingActivity(false);
    if (room && realtimeClientRef.current) {
      realtimeClientRef.current.leaveRoom(room.id);
      realtimeClientRef.current.disconnect();
      realtimeClientRef.current = null;
    }
    navigateTo("/dashboard");
  };

  // 8. Copiar ID / Copiar enlace directo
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

  // 9. Editar y eliminar sala (solo anfitrión — US-07)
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
      realtimeClientRef.current?.disconnect();
      realtimeClientRef.current = null;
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

  const handleMobileTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    current: MobileSectionTab
  ) => {
    const order: MobileSectionTab[] = ["chat", "participants", "actions"];
    const idx = order.indexOf(current);
    let nextTab: MobileSectionTab | null = null;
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

  const isHost = Boolean(room && room.hostId === user.uid);

  // Lista unificada: TODOS los miembros de la sala (En línea + Desconectados siempre visibles)
  const unifiedMembers: UnifiedRoomMember[] = useMemo(() => {
    if (!room) return [];

    const onlineByUid = new Map<string, RoomParticipant>();
    for (const p of onlineParticipants) {
      onlineByUid.set(p.uid, p);
    }

    const memberMap = new Map<string, UnifiedRoomMember>();

    // 1. Miembros persistidos en la sala (anfitrión + todos los que se han unido)
    for (const m of knownMembers) {
      const online = onlineByUid.get(m.uid);
      const isSelf = m.uid === user.uid;
      const isOnline = hasSyncedPresence
        ? Boolean(online)
        : isSelf || Boolean(online);

      memberMap.set(m.uid, {
        uid: m.uid,
        fullName:
          online?.name || m.fullName || online?.displayName || m.username || "Estudiante",
        username: online?.username || m.username || null,
        avatar: online?.avatar || online?.picture || m.avatar || null,
        isHost: m.uid === room.hostId,
        isSelf,
        isOnline,
        isTyping: Boolean(typingUids[m.uid]) && isOnline,
      });
    }

    // 2. Cualquier usuario conectado en vivo que aún no estuviera en knownMembers
    for (const p of onlineParticipants) {
      if (memberMap.has(p.uid)) continue;
      const isSelf = p.uid === user.uid;
      memberMap.set(p.uid, {
        uid: p.uid,
        fullName: p.name || p.displayName || p.username || "Estudiante",
        username: p.username || null,
        avatar: p.avatar || p.picture || null,
        isHost: p.uid === room.hostId,
        isSelf,
        isOnline: true,
        isTyping: Boolean(typingUids[p.uid]),
      });
    }

    // 3. Garantiza que el usuario actual y el anfitrión siempre figuren
    if (!memberMap.has(user.uid)) {
      memberMap.set(user.uid, {
        uid: user.uid,
        fullName: userFullName,
        username: user.username,
        avatar: user.avatar || null,
        isHost: room.hostId === user.uid,
        isSelf: true,
        isOnline: hasSyncedPresence ? onlineByUid.has(user.uid) : true,
        isTyping: false,
      });
    }

    if (room.hostId && !memberMap.has(room.hostId)) {
      memberMap.set(room.hostId, {
        uid: room.hostId,
        fullName: room.hostUsername || "Anfitrión",
        username: room.hostUsername || null,
        avatar: null,
        isHost: true,
        isSelf: room.hostId === user.uid,
        isOnline: onlineByUid.has(room.hostId),
        isTyping: Boolean(typingUids[room.hostId]),
      });
    }

    const list = Array.from(memberMap.values());
    list.sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      return a.fullName.localeCompare(b.fullName, "es");
    });

    return list;
  }, [
    room,
    knownMembers,
    onlineParticipants,
    hasSyncedPresence,
    typingUids,
    user.uid,
    user.username,
    user.avatar,
    userFullName,
  ]);

  const membersByUid = useMemo(() => {
    const map = new Map<string, UnifiedRoomMember>();
    for (const m of unifiedMembers) {
      map.set(m.uid, m);
    }
    return map;
  }, [unifiedMembers]);

  const onlineCount = useMemo(
    () => unifiedMembers.filter((m) => m.isOnline).length,
    [unifiedMembers]
  );

  const otherConnectedCount = useMemo(
    () => unifiedMembers.filter((m) => m.isOnline && !m.isSelf).length,
    [unifiedMembers]
  );

  const hostMember = useMemo(
    () => (room ? membersByUid.get(room.hostId) : undefined),
    [room, membersByUid]
  );

  const typingNames = useMemo(() => Object.values(typingUids), [typingUids]);

  const connectionBadge = useMemo(() => {
    switch (connectionStatus) {
      case "connected":
        return {
          label: "Conectado",
          className: "border-[#B7E7CF] bg-[#E6F7EF] text-[#14533C]",
          spinning: false,
        };
      case "reconnecting":
        return {
          label: "Reconectando...",
          className: "border-[#F5DFC6] bg-[#FEF3E6] text-[#7C4A15]",
          spinning: true,
        };
      case "disconnected":
        return {
          label: "Desconectado",
          className: "border-red-300 bg-red-50 text-red-800",
          spinning: false,
        };
      default:
        return {
          label: "Conectando...",
          className: "border-[#F5DFC6] bg-[#FEF3E6] text-[#7C4A15]",
          spinning: true,
        };
    }
  }, [connectionStatus]);

  const headerSessionSlot =
    status === "ready" && room ? (
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5DFC6] bg-[#FEF3E6] px-3 py-1.5 font-mono text-xs font-bold text-[#7C4A15]"
          aria-label={`Duración de la sesión: ${formatElapsedTime(elapsedSeconds)}`}
        >
          <Icon name="clock" size={14} />
          <span>{formatElapsedTime(elapsedSeconds)}</span>
          <span className="font-sans font-semibold">· Sesión de grupo</span>
        </span>
      </div>
    ) : undefined;

  return (
    <div className="room-canvas-bg flex min-h-screen flex-col text-[#2D1D1B] selection:bg-[#D32F2F]/20">
      <PostLoginHeader
        currentPath="/salas"
        user={user}
        navigateTo={navigateTo}
        onLogout={onLogout}
        sessionSlot={headerSessionSlot}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-3 pb-8 pt-4 focus:outline-none sm:px-6 lg:px-8 lg:pt-6"
      >
        {/* Regiones aria-live="polite" WCAG 2.2 AA (S3-C09): anuncian mensajes y presencia sin mover el foco */}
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
            className="mx-auto mt-6 w-full max-w-xl rounded-[22px] border border-[#EAE0D8] bg-white p-8 text-center shadow-[0_8px_30px_-10px_rgba(45,29,27,0.1)] sm:p-12"
          >
            <div
              className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-red-50 text-[#D32F2F]"
              aria-hidden="true"
            >
              <Icon name="alertCircle" size={30} />
            </div>
            <h1
              id="room-not-found-heading"
              className="text-2xl font-extrabold text-[#2D1D1B]"
            >
              Sala no encontrada
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#6E5550]">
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
            className="mx-auto mt-6 w-full max-w-xl rounded-[22px] border border-[#EAE0D8] bg-white p-6 shadow-[0_8px_30px_-10px_rgba(45,29,27,0.1)] sm:p-8"
          >
            <h1
              id="room-error-heading"
              className="mb-3 text-xl font-extrabold text-[#2D1D1B]"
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
          <div className="flex flex-1 flex-col gap-4">
            {/* Barra móvil persistente (< lg): mantiene temporizador, estado y "Salir de la sala" siempre visibles */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EAE0D8] bg-white px-3.5 py-2.5 shadow-sm lg:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#F5DFC6] bg-[#FEF3E6] px-2 py-1 font-mono text-[11px] font-bold text-[#7C4A15]">
                  <Icon name="clock" size={12} />
                  {formatElapsedTime(elapsedSeconds)}
                </span>
                <span
                  role="status"
                  aria-live="polite"
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${connectionBadge.className}`}
                >
                  {connectionBadge.spinning ? (
                    <Spinner size="sm" tone="brand" />
                  ) : connectionStatus === "connected" ? (
                    <span
                      className="size-2 rounded-full bg-[#16a34a]"
                      aria-hidden="true"
                    />
                  ) : null}
                  {connectionBadge.label}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLeaveRoom}
                aria-label="Salir de la sala y volver al panel"
                className="app-focus inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#B83B28] px-3 py-1.5 text-xs font-bold text-[#ffffff] shadow-sm transition hover:bg-[#9E2F1E] active:scale-[0.98]"
              >
                <Icon name="doorOpen" size={14} />
                <span>Salir de la sala</span>
              </button>
            </div>

            {/* Selector de pestañas en móvil (< 1024px) */}
            <div
              role="tablist"
              aria-label="Secciones de la sala"
              className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#EAE0D8] bg-white p-1.5 shadow-sm lg:hidden"
            >
              {(
                [
                  {
                    id: "chat" as const,
                    label: "Chat",
                    icon: "messageSquare" as const,
                    badge:
                      unreadMobileChatCount > 0 ? unreadMobileChatCount : null,
                  },
                  {
                    id: "participants" as const,
                    label: "Participantes",
                    icon: "users" as const,
                    badge: `${onlineCount}/${unifiedMembers.length}`,
                  },
                  {
                    id: "actions" as const,
                    label: "Herramientas",
                    icon: "sliders" as const,
                    badge: null,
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
                    className={`app-focus inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                      selected
                        ? "bg-[#2D1D1B] text-[#ffffff] shadow-sm"
                        : "text-[#553B38] hover:bg-[#FAF5F0] hover:text-[#2D1D1B]"
                    }`}
                  >
                    <Icon name={tab.icon} size={15} />
                    <span className="truncate">{tab.label}</span>
                    {tab.badge !== null && (
                      <span
                        className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          selected
                            ? "bg-white text-[#2D1D1B]"
                            : tab.id === "chat"
                              ? "bg-[#D32F2F] text-[#ffffff]"
                              : "bg-[#F3ECE6] text-[#2D1D1B]"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {connectionStatus === "disconnected" && connectionDetail && (
              <Alert variant="error" compact>
                {connectionDetail}
              </Alert>
            )}

            {/* 3 Columnas estilo diseño de referencia: Izquierda Herramientas · Centro Chat · Derecha Participantes */}
            <div className="grid flex-1 gap-5 lg:grid-cols-12 lg:items-stretch">
              {/* COLUMNA IZQUIERDA: Herramientas y Acceso */}
              <section
                id="room-panel-actions"
                aria-labelledby="actions-heading"
                className={`${
                  mobileTab === "actions" ? "flex" : "hidden"
                } flex-col rounded-[22px] border border-[#EAE0D8] bg-white shadow-[0_6px_26px_-8px_rgba(45,29,27,0.08)] lg:col-span-3 lg:flex lg:min-h-[650px]`}
              >
                <div className="flex items-center gap-2.5 border-b border-[#F2EAE4] px-5 py-4">
                  <span
                    className="grid size-8 place-items-center rounded-xl bg-[#FCECE8] text-[#C8322B]"
                    aria-hidden="true"
                  >
                    <Icon name="sliders" size={16} />
                  </span>
                  <h2
                    id="actions-heading"
                    className="text-[15px] font-extrabold text-[#2D1D1B]"
                  >
                    Herramientas y Acceso
                  </h2>
                </div>

                <div className="flex flex-1 flex-col gap-4 p-4">
                  {/* ACCESO RÁPIDO */}
                  <div>
                    <p className="mb-2 px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6E5550]">
                      Acceso rápido
                    </p>
                    <div className="rounded-2xl border border-[#EFE5DE] bg-[#FFFDFB] p-3.5 shadow-sm">
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#2D1D1B]">
                        <Icon
                          name="share"
                          size={15}
                          className="text-[#70524F]"
                        />
                        <h3>Compartir sala</h3>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#6E5550]">
                        Pasa este código a tus compañeros de clase para que
                        entren al instante:
                      </p>

                      {/* Caja de código estilo oscuro + beige */}
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#EAE0D8] bg-[#F7F1EC] p-2">
                        <code className="truncate pl-1.5 font-mono text-sm font-extrabold tracking-wide text-[#2D1D1B]">
                          {room.id}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyId()}
                          aria-label={`Copiar ID de la sala ${room.name}: ${room.id}`}
                          className="app-focus inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#2D1D1B] px-3 py-1.5 text-xs font-bold text-[#ffffff] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#402B29] hover:shadow active:scale-[0.98]"
                        >
                          <Icon name={copiedId ? "check" : "copy"} size={13} />
                          <span>{copiedId ? "¡Copiado!" : "Copiar ID"}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopyDirectLink()}
                        className="app-focus mt-2.5 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6DAD2] bg-white px-3 text-xs font-bold text-[#2D1D1B] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#2D1D1B]/35 hover:bg-[#FAF6F2] active:scale-[0.98]"
                      >
                        <Icon name={copiedLink ? "check" : "link"} size={14} />
                        <span>
                          {copiedLink
                            ? "¡Enlace copiado!"
                            : "Copiar Enlace Directo"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* RESUMEN DE SESIÓN */}
                  <div>
                    <p className="mb-2 px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6E5550]">
                      Resumen de sesión
                    </p>
                    <div className="rounded-2xl border border-[#EFE5DE] bg-[#FFFDFB] p-3.5 shadow-sm">
                      <div className="mb-2.5 flex items-center gap-1.5 text-sm font-extrabold text-[#2D1D1B]">
                        <Icon
                          name="info"
                          size={15}
                          className="text-[#70524F]"
                        />
                        <h3>Detalles de la sala</h3>
                      </div>

                      <dl className="space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <dt className="shrink-0 text-[#6E5550]">
                            Anfitrión:
                          </dt>
                          <dd className="min-w-0 truncate text-right font-bold text-[#2D1D1B]">
                            {hostMember &&
                            hostMember.fullName !== room.hostUsername
                              ? `${hostMember.fullName} (@${room.hostUsername})`
                              : `@${room.hostUsername}`}
                          </dd>
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <dt className="shrink-0 text-[#6E5550]">Tu rol:</dt>
                          <dd className="min-w-0 truncate text-right font-bold text-[#2D1D1B]">
                            {isHost ? "Anfitrión" : "Invitado"} en {room.name}
                          </dd>
                        </div>
                        {room.createdAt && (
                          <div className="flex items-start justify-between gap-2">
                            <dt className="shrink-0 text-[#6E5550]">Creada:</dt>
                            <dd className="text-right font-bold text-[#2D1D1B]">
                              {formatCreatedLabel(room.createdAt)}
                            </dd>
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <dt className="shrink-0 text-[#6E5550]">
                            Historial:
                          </dt>
                          <dd className="text-right font-bold text-[#2D1D1B]">
                            {messages.length}
                            {hasMoreMessages ? "+" : ""}{" "}
                            {messages.length === 1
                              ? "mensaje guardado"
                              : "mensajes guardados"}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  {/* ADMINISTRACIÓN DEL ANFITRIÓN (US-07: visible SOLO para room.hostId === user.uid) */}
                  {isHost && (
                    <div>
                      <p className="mb-2 px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#991B1B]">
                        Administración del anfitrión
                      </p>
                      <div className="space-y-2 rounded-2xl border border-[#F2CBC4] bg-[#FFF9F8] p-3.5 shadow-sm">
                        <button
                          ref={editBtnRef}
                          type="button"
                          onClick={() => setEditModalOpen(true)}
                          className="app-focus inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#E5D7CE] bg-white px-3 text-xs font-bold text-[#2D1D1B] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#2D1D1B]/40 hover:bg-[#FAF6F2] active:scale-[0.98]"
                        >
                          <Icon name="edit" size={14} />
                          <span>Editar nombre de la sala</span>
                        </button>
                        <button
                          ref={deleteBtnRef}
                          type="button"
                          onClick={() => {
                            setDeleteError("");
                            setDeleteModalOpen(true);
                          }}
                          className="app-focus inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-3 text-xs font-bold text-red-700 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#D32F2F] hover:bg-red-50 active:scale-[0.98]"
                        >
                          <Icon name="trash" size={14} />
                          <span>Eliminar sala</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Botón prominente inferior Salir de la sala (como en la imagen) */}
                  <div className="mt-auto pt-2">
                    <button
                      type="button"
                      onClick={handleLeaveRoom}
                      aria-label="Salir de la sala y terminar mi sesión actual"
                      className="app-focus flex w-full items-center gap-3 rounded-2xl bg-[#B83B28] px-4 py-3 text-left text-[#ffffff] shadow-md shadow-[#B83B28]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#9E2F1E] hover:shadow-lg active:scale-[0.98]"
                    >
                      <span
                        className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15"
                        aria-hidden="true"
                      >
                        <Icon name="doorOpen" size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-extrabold leading-tight text-[#ffffff]">
                          Salir de la sala
                        </span>
                        <span className="mt-0.5 block text-[11px] font-medium text-[#FFF5F3]">
                          Terminar mi sesión actual
                        </span>
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              {/* COLUMNA CENTRAL: Chat de la sala */}
              <section
                id="room-panel-chat"
                aria-labelledby="chat-heading"
                className={`${
                  mobileTab === "chat" ? "flex" : "hidden"
                } h-[calc(100vh-14.5rem)] min-h-[500px] flex-col overflow-hidden rounded-[22px] border border-[#EAE0D8] bg-white shadow-[0_6px_26px_-8px_rgba(45,29,27,0.08)] lg:col-span-6 lg:flex lg:h-[calc(100vh-8.5rem)] lg:min-h-[650px] lg:max-h-[780px]`}
              >
                {/* Encabezado del chat */}
                <div className="flex items-center justify-between gap-3 border-b border-[#F2EAE4] px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FCECE8] text-[#C8322B]"
                      aria-hidden="true"
                    >
                      <Icon name="messageSquare" size={18} />
                    </span>
                    <div className="min-w-0">
                      <h1
                        id="chat-heading"
                        className="truncate text-base font-extrabold tracking-tight text-[#2D1D1B] sm:text-[17px]"
                      >
                        Chat de {room.name}
                      </h1>
                      <p className="truncate text-xs font-medium text-[#6E5550]">
                        Sala {room.id} · Guardado en la nube
                      </p>
                    </div>
                  </div>

                  <span
                    role="status"
                    aria-live="polite"
                    className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold sm:inline-flex ${connectionBadge.className}`}
                  >
                    {connectionBadge.spinning ? (
                      <Spinner size="sm" tone="brand" />
                    ) : connectionStatus === "connected" ? (
                      <span
                        className="relative flex size-2"
                        aria-hidden="true"
                      >
                        <span className="animate-status-ping absolute inline-flex size-full rounded-full bg-[#16a34a]" />
                        <span className="relative inline-flex size-2 rounded-full bg-[#16a34a]" />
                      </span>
                    ) : (
                      <Icon name="wifiOff" size={12} />
                    )}
                    <span>{connectionBadge.label}</span>
                  </span>
                </div>

                {/* Banner de mensajes fijados (como en el diseño de referencia) */}
                {pinnedMessage && !pinnedBannerDismissed && (
                  <div
                    role="region"
                    aria-label="Mensajes fijados"
                    className="flex items-start justify-between gap-3 border-b border-[#EFE2D6] bg-[#FAF1E8] px-5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#2D1D1B]">
                        <Icon
                          name="pin"
                          size={13}
                          className="text-[#925818]"
                        />
                        <span>Mensajes fijados (1)</span>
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
                        className="app-focus grid size-7 place-items-center rounded-lg text-[#6E5550] transition hover:bg-white/80 hover:text-[#2D1D1B]"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Área scrollable de mensajes */}
                <div className="relative flex-1 overflow-hidden chat-study-pattern">
                  <div
                    ref={chatScrollRef}
                    onScroll={handleChatScroll}
                    tabIndex={0}
                    aria-label="Historial de mensajes del chat"
                    className="app-focus chat-scroll-warm h-full overflow-y-auto px-4 py-4 sm:px-5"
                  >
                    {messagesStatus === "ready" && hasMoreMessages && (
                      <div className="mb-4 flex justify-center">
                        <Button
                          type="button"
                          variant="secondary"
                          loading={loadingOlder}
                          loadingText="Cargando anteriores..."
                          onClick={() => void handleLoadOlderMessages()}
                          className="min-h-9 rounded-full border-[#E5D7CE] bg-white px-4 text-xs shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]"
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
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                              className="min-h-10 shrink-0 px-3.5 text-xs"
                            >
                              <Icon name="refresh" size={14} />
                              Reintentar
                            </Button>
                          </div>
                        </Alert>
                      </div>
                    )}

                    {messagesStatus === "ready" && messages.length === 0 && (
                      <div className="flex h-full flex-col items-center justify-center px-3 py-8">
                        <div className="w-full max-w-md rounded-3xl border border-[#EAE0D8] bg-white p-6 text-center shadow-[0_8px_24px_-12px_rgba(45,29,27,0.12)]">
                          <div
                            className="animate-soft-float mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-[#FCECE8] text-[#D32F2F]"
                            aria-hidden="true"
                          >
                            <Icon name="messageSquare" size={26} />
                          </div>
                          <p className="text-base font-extrabold text-[#2D1D1B]">
                            Aún no hay mensajes en esta sala. ¡Comienza la
                            conversación!
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#6E5550]">
                            Comparte apuntes, dudas o recursos con tu equipo, o
                            elige un saludo rápido para romper el hielo:
                          </p>
                          <div
                            className="mt-4 flex flex-wrap items-center justify-center gap-2"
                            role="group"
                            aria-label="Saludos rápidos para el chat"
                          >
                            {QUICK_GREETING_CHIPS.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => handleQuickGreetingClick(chip)}
                                className="app-focus inline-flex min-h-9 items-center rounded-full border border-[#E6DAD2] bg-[#FAF6F2] px-3.5 py-1.5 text-xs font-bold text-[#2D1D1B] transition-all hover:-translate-y-0.5 hover:border-[#D32F2F] hover:bg-[#FFF1EE] hover:text-[#991B1B] active:scale-[0.98]"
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
                        className="w-full space-y-3.5"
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
                            ? membersByUid.get(messageSenderId)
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
                          const usernameHandle =
                            !msg.authorDeleted &&
                            (msg.senderUsername?.trim() || msgMember?.username)
                              ? `@${(
                                  msg.senderUsername?.trim() ||
                                  msgMember?.username ||
                                  ""
                                ).replace(/^@/, "")}`
                              : null;
                          const timeFormatted = formatMessageTime(
                            msg.createdAt
                          );
                          const isPinned = pinnedMessage?.id === msg.id;

                          const avatarNode = (
                            <span
                              className={`grid size-8 shrink-0 overflow-hidden place-items-center rounded-full text-[11px] font-extrabold shadow-sm ${
                                isOwn
                                  ? "bg-[#14533C] text-[#ffffff]"
                                  : "bg-[#D9736C] text-[#ffffff]"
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
                              className={`group relative max-w-[82%] rounded-2xl px-4 py-2.5 sm:max-w-[78%] ${
                                isOwn
                                  ? "rounded-br-sm bg-gradient-to-br from-[#D32F2F] to-[#B91C1C] text-[#ffffff] shadow-[0_6px_18px_-8px_rgba(185,28,28,0.45)]"
                                  : "rounded-bl-sm border border-[#EDE3DC] bg-white text-[#2D1D1B] shadow-[0_2px_10px_-4px_rgba(45,29,27,0.08)]"
                              }`}
                            >
                              {/* Orden exacto para lectores de pantalla (S3-C09): autor, hora y texto */}
                              <header className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <span
                                  className={`inline-flex flex-wrap items-center gap-1.5 text-xs ${
                                    isOwn
                                      ? "font-bold text-[#ffffff]"
                                      : "font-extrabold text-[#2D1D1B]"
                                  }`}
                                >
                                  <span>{authorPrimary}</span>
                                  {!isOwn &&
                                    usernameHandle &&
                                    usernameHandle.slice(1) !==
                                      authorPrimary && (
                                      <span className="font-medium text-[#6E5550]">
                                        {usernameHandle}
                                      </span>
                                    )}
                                  {isOwn ? (
                                    <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px] font-bold text-[#ffffff]">
                                      Tú
                                    </span>
                                  ) : senderIsHost ? (
                                    <span className="rounded-md bg-[#FEF3DF] px-1.5 py-0.5 text-[10px] font-bold text-[#925818]">
                                      Anfitrión
                                    </span>
                                  ) : null}
                                </span>

                                <div className="flex items-center gap-1.5">
                                  <time
                                    dateTime={msg.createdAt}
                                    className={`font-mono text-[11px] font-semibold ${
                                      isOwn
                                        ? "text-[#FFF5F5]"
                                        : "text-[#6E5550]"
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
                                        ? "text-[#FFF5F5] hover:bg-black/20"
                                        : "text-[#6E5550] hover:bg-[#FAF5F0] hover:text-[#2D1D1B]"
                                    }`}
                                  >
                                    <Icon name="pin" size={12} />
                                  </button>
                                </div>
                              </header>

                              <p
                                className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${
                                  isOwn
                                    ? "font-medium text-[#ffffff]"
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
                              className={`animate-message-in flex w-full items-end gap-2.5 ${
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

                    {/* Indicador sutil en el chat si otro participante está escribiendo */}
                    {typingNames.length > 0 && (
                      <p
                        role="status"
                        aria-live="polite"
                        className="mt-3 flex items-center gap-2 pl-10 text-xs font-semibold text-[#6E5550]"
                      >
                        <span
                          className="inline-block size-2 animate-pulse rounded-full bg-[#16a34a]"
                          aria-hidden="true"
                        />
                        <span>
                          {typingNames.length === 1
                            ? `${typingNames[0]} está escribiendo...`
                            : `${typingNames.slice(0, 2).join(" y ")} están escribiendo...`}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Botón flotante "Nuevos mensajes" estilo mockup */}
                  {unreadBelowCount > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
                      <button
                        type="button"
                        onClick={() => scrollChatToBottom(true)}
                        className="app-focus animate-new-messages-pill pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#E5D7CE] bg-white px-4 py-1.5 text-xs font-bold text-[#2D1D1B] shadow-[0_6px_20px_-4px_rgba(45,29,27,0.2)] transition hover:bg-[#FAF5F0] active:scale-[0.98]"
                      >
                        <Icon name="arrowDown" size={14} />
                        <span>
                          Nuevos mensajes
                          {unreadBelowCount > 1 ? ` (${unreadBelowCount})` : ""}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Área de redacción con barra de herramientas estilo mockup */}
                <div className="border-t border-[#F0E6DF] bg-white px-4 pb-3.5 pt-3">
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

                  {/* Popover: Añadir recurso (enlace de estudio) */}
                  {resourcePopoverOpen && (
                    <form
                      onSubmit={handleInsertResource}
                      className="mb-2.5 rounded-2xl border border-[#EAE0D8] bg-[#FAF6F2] p-3"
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
                          className="app-focus grid size-6 place-items-center rounded-md text-[#6E5550] hover:bg-white"
                        >
                          <Icon name="x" size={14} />
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={resourceTitle}
                          onChange={(e) => setResourceTitle(e.target.value)}
                          placeholder="Título (ej. Taller PDF)"
                          aria-label="Título del recurso"
                          className="app-focus h-9 rounded-lg border border-[#E2D4CA] bg-white px-2.5 text-xs text-[#2D1D1B] placeholder:text-[#6E5550]"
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
                          className="app-focus h-9 rounded-lg border border-[#E2D4CA] bg-white px-2.5 text-xs text-[#2D1D1B] placeholder:text-[#6E5550]"
                        />
                      </div>
                      {resourceError && (
                        <p className="mt-1.5 text-xs font-semibold text-red-700">
                          {resourceError}
                        </p>
                      )}
                      <div className="mt-2 flex justify-end">
                        <button
                          type="submit"
                          className="app-focus rounded-lg bg-[#2D1D1B] px-3 py-1.5 text-xs font-bold text-[#ffffff] hover:bg-[#402B29]"
                        >
                          Insertar enlace
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Popover: Emojis rápidos */}
                  {emojiPickerOpen && (
                    <div
                      role="group"
                      aria-label="Insertar emoji rápido"
                      className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-[#EAE0D8] bg-[#FAF6F2] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-1">
                        {STUDY_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              insertIntoDraft(emoji);
                              setEmojiPickerOpen(false);
                            }}
                            aria-label={`Insertar ${emoji}`}
                            className="app-focus grid size-8 place-items-center rounded-lg text-base transition hover:bg-white active:scale-95"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setEmojiPickerOpen(false)}
                        aria-label="Cerrar selector de emojis"
                        className="app-focus grid size-7 place-items-center rounded-md text-[#6E5550] hover:bg-white"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleChatFormSubmit}>
                    <div className="rounded-xl border border-[#E6DAD2] bg-white transition-all duration-200 focus-within:border-[#D32F2F] focus-within:ring-4 focus-within:ring-[#D32F2F]/12">
                      <label htmlFor="chat-message-input" className="sr-only">
                        Escribe un mensaje para el grupo
                      </label>
                      <textarea
                        ref={chatInputRef}
                        id="chat-message-input"
                        name="message"
                        rows={1}
                        maxLength={MAX_MESSAGE_LENGTH}
                        value={draftMessage}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setDraftMessage(nextVal);
                          if (chatInputError) setChatInputError("");
                          notifyTypingActivity(Boolean(nextVal.trim()));
                        }}
                        onKeyDown={handleChatKeyDown}
                        placeholder="Escribe un mensaje para el grupo..."
                        aria-describedby="chat-input-hint"
                        disabled={sendingMessage}
                        className="app-focus block max-h-28 min-h-[44px] w-full resize-y rounded-[11px] border-0 bg-transparent px-3.5 py-2.5 text-sm text-[#2D1D1B] placeholder:text-[#6E5550] disabled:opacity-60"
                      />
                    </div>

                    {/* Barra inferior del compositor: herramientas + contador + Enviar mensaje */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setResourcePopoverOpen((open) => !open);
                            setEmojiPickerOpen(false);
                          }}
                          aria-expanded={resourcePopoverOpen}
                          className="app-focus inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#EAE0D8] bg-[#FAF6F2] px-2.5 py-1.5 text-xs font-bold text-[#2D1D1B] transition hover:border-[#D32F2F]/40 hover:bg-[#FFF1EE] active:scale-[0.98]"
                        >
                          <Icon name="plus" size={13} />
                          <span>Añadir recurso</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setEmojiPickerOpen((open) => !open);
                            setResourcePopoverOpen(false);
                          }}
                          aria-expanded={emojiPickerOpen}
                          aria-label="Insertar emoji"
                          className="app-focus grid size-9 place-items-center rounded-lg border border-[#EAE0D8] bg-[#FAF6F2] text-[#402B29] transition hover:border-[#D32F2F]/40 hover:bg-[#FFF1EE] active:scale-[0.98]"
                        >
                          <Icon name="smile" size={16} />
                        </button>

                        <button
                          type="button"
                          onClick={() => insertIntoDraft("📝 Apunte: ")}
                          className="app-focus hidden min-h-9 items-center gap-1 rounded-lg border border-[#EAE0D8] bg-[#FAF6F2] px-2.5 py-1.5 text-xs font-bold text-[#2D1D1B] transition hover:border-[#D32F2F]/40 hover:bg-[#FFF1EE] active:scale-[0.98] sm:inline-flex"
                        >
                          <Icon name="paperclip" size={13} />
                          <span>Adjuntar apunte</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs font-semibold text-[#6E5550]">
                          {draftMessage.trim().length} / {MAX_MESSAGE_LENGTH}
                        </span>
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={
                            !draftMessage.trim() ||
                            sendingMessage ||
                            connectionStatus !== "connected"
                          }
                          loading={sendingMessage}
                          loadingText="Enviando..."
                          aria-label="Enviar mensaje"
                          className="min-h-10 rounded-xl bg-[#D32F2F] px-4 text-xs shadow-sm shadow-[#D32F2F]/25 transition-all hover:-translate-y-0.5 hover:bg-[#B91C1C] hover:shadow-md active:scale-[0.98]"
                        >
                          <Icon name="send" size={14} />
                          <span>Enviar mensaje</span>
                        </Button>
                      </div>
                    </div>

                    <p
                      id="chat-input-hint"
                      className="mt-1.5 text-[11px] font-medium text-[#6E5550]"
                    >
                      Enter para enviar · Shift+Enter para nueva línea
                    </p>
                  </form>
                </div>
              </section>

              {/* COLUMNA DERECHA: Participantes (En línea + Desconectados siempre visibles) */}
              <section
                id="room-panel-participants"
                aria-labelledby="participants-heading"
                className={`${
                  mobileTab === "participants" ? "flex" : "hidden"
                } flex-col rounded-[22px] border border-[#EAE0D8] bg-white shadow-[0_6px_26px_-8px_rgba(45,29,27,0.08)] lg:col-span-3 lg:flex lg:min-h-[650px]`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#F2EAE4] px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="grid size-8 place-items-center rounded-xl bg-[#FCECE8] text-[#C8322B]"
                      aria-hidden="true"
                    >
                      <Icon name="users" size={16} />
                    </span>
                    <h2
                      id="participants-heading"
                      className="text-[15px] font-extrabold text-[#2D1D1B]"
                    >
                      Participantes
                    </h2>
                  </div>
                  <span
                    aria-label={`${onlineCount} activos de ${unifiedMembers.length} participantes`}
                    className="inline-flex items-center rounded-full border border-[#B7E7CF] bg-[#E6F7EF] px-2.5 py-0.5 text-[11px] font-extrabold text-[#14533C]"
                  >
                    {onlineCount} {onlineCount === 1 ? "activo" : "activos"}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-4 p-4">
                  <ul
                    aria-label="Lista de participantes de la sala (en línea y desconectados)"
                    className="space-y-2.5"
                  >
                    {unifiedMembers.map((member) => {
                      const roleLabel = member.isHost
                        ? "Anfitrión"
                        : "Invitado";
                      const subIdentity = member.isSelf
                        ? `Tú · ${roleLabel}`
                        : member.username
                          ? `@${member.username} · ${roleLabel}`
                          : roleLabel;

                      return (
                        <li
                          key={member.uid}
                          className={`animate-participant-in flex items-center gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                            member.isOnline
                              ? "border-[#EAE0D8] bg-white shadow-sm hover:-translate-y-0.5 hover:border-[#D32F2F]/35 hover:shadow-md"
                              : "border-[#EFE7E1] bg-[#FAF7F4]/90"
                          }`}
                        >
                          <div className="relative shrink-0">
                            <span
                              className={`grid size-11 overflow-hidden place-items-center rounded-full text-sm font-extrabold text-[#ffffff] shadow-sm ${
                                !member.isOnline
                                  ? "bg-[#8A7C77]"
                                  : member.isSelf
                                    ? "bg-[#14533C] ring-2 ring-[#14533C]/20 ring-offset-2 ring-offset-white"
                                    : "bg-[#D9736C] ring-2 ring-[#D9736C]/25 ring-offset-2 ring-offset-white"
                              }`}
                              aria-hidden="true"
                            >
                              <AvatarBadgeContent
                                avatar={member.avatar}
                                fallback={getInitials(member.fullName)}
                              />
                            </span>

                            {/* Punto de estado: verde animado (En línea) o gris (Desconectado) */}
                            <span
                              className="absolute -bottom-0.5 -right-0.5 flex size-3.5 items-center justify-center"
                              aria-hidden="true"
                            >
                              {member.isOnline && (
                                <span className="animate-status-ping absolute inline-flex size-full rounded-full bg-[#16a34a]/70" />
                              )}
                              <span
                                className={`relative block size-3 rounded-full border-2 border-white ${
                                  member.isOnline
                                    ? "bg-[#16a34a]"
                                    : "bg-[#9CA3AF]"
                                }`}
                              />
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-sm font-extrabold ${
                                member.isOnline
                                  ? "text-[#2D1D1B]"
                                  : "text-[#5C534F]"
                              }`}
                            >
                              {member.fullName}
                            </p>
                            <p className="truncate text-xs font-medium text-[#6E5550]">
                              {subIdentity}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-bold">
                              {member.isTyping ? (
                                <span className="inline-flex items-center gap-1 text-[#14533C]">
                                  <span
                                    className="size-1.5 animate-pulse rounded-full bg-[#16a34a]"
                                    aria-hidden="true"
                                  />
                                  Escribiendo...
                                </span>
                              ) : member.isOnline ? (
                                <span className="inline-flex items-center gap-1 text-[#14533C]">
                                  <span
                                    className="size-1.5 rounded-full bg-[#16a34a]"
                                    aria-hidden="true"
                                  />
                                  En línea
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#5C534F]">
                                  <span
                                    className="size-1.5 rounded-full bg-[#9CA3AF]"
                                    aria-hidden="true"
                                  />
                                  Desconectado
                                </span>
                              )}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Tarjeta inferior cálida "¿Estudian solos?" (como en el diseño de referencia) */}
                  <div className="mt-auto rounded-2xl border border-[#F0E3D9] bg-[#FBF4EE] p-4">
                    <div className="mb-2 flex justify-end">
                      <StudyPairIllustration />
                    </div>
                    <h3 className="text-sm font-extrabold text-[#2D1D1B]">
                      ¿Estudian solos?
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#6E5550]">
                      Invita a tu equipo de{" "}
                      <strong className="font-bold text-[#2D1D1B]">
                        {room.name}
                      </strong>
                      . Comparte el ID{" "}
                      <code className="font-mono font-extrabold text-[#2D1D1B]">
                        {room.id}
                      </code>{" "}
                      o envía el enlace de invitación rápida.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyId()}
                      className="app-focus mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5D7CE] bg-white px-3 text-xs font-bold text-[#2D1D1B] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#2D1D1B]/35 hover:shadow active:scale-[0.98]"
                    >
                      <Icon name={copiedId ? "check" : "copy"} size={14} />
                      <span>
                        {copiedId ? "¡ID copiado!" : "Copiar ID de Sala"}
                      </span>
                    </button>
                  </div>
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

      <footer className="border-t border-[#EFE5DE] py-3.5 text-center text-xs font-medium text-[#6E5550]">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA · Conexión cifrada
      </footer>
    </div>
  );
}
