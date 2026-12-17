import { io, Socket } from 'socket.io-client';
import {
  ChatMessage,
  PinnedMessage,
  RoomAvDevices,
  RoomParticipant,
  RoomParticipantRole,
} from '../types/room';

const PRODUCTION_RENDER_REALTIME_URL =
  'https://studyroom-backend-realtime.onrender.com';

export function resolveRealtimeBaseUrl(): string {
  const envUrl = import.meta.env.VITE_REALTIME_URL;
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    if (window.location.hostname.endsWith('.vercel.app')) {
      return PRODUCTION_RENDER_REALTIME_URL;
    }
    if (
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      return `http://${window.location.hostname}:4001`;
    }
  }
  return (envUrl || 'http://localhost:4001').replace(/\/+$/, '');
}

export const REALTIME_BASE_URL = resolveRealtimeBaseUrl();

export type SocketConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface RoomParticipantsEvent {
  roomId: string;
  participants: RoomParticipant[];
}

export interface RoomUserPresenceEvent {
  roomId: string;
  socketId: string;
  userId?: string;
  uid: string;
  username?: string | null;
  name?: string | null;
  avatar?: string | null;
  picture?: string | null;
  displayName: string;
  role?: RoomParticipantRole;
  isHost?: boolean;
  devices?: RoomAvDevices;
  joinedAt?: string;
  leftAt?: string;
}

export interface RoomAvStateChangeEvent {
  roomId: string;
  socketId: string;
  userId?: string;
  uid: string;
  username?: string | null;
  name?: string | null;
  displayName?: string;
  devices: RoomAvDevices;
  updatedAt?: string;
}

export interface WebRtcOfferEvent {
  from: string;
  fromUserId?: string;
  roomId?: string;
  offer: RTCSessionDescriptionInit;
}

export interface WebRtcAnswerEvent {
  from: string;
  fromUserId?: string;
  roomId?: string;
  answer: RTCSessionDescriptionInit;
}

export interface WebRtcIceCandidateEvent {
  from: string;
  fromUserId?: string;
  roomId?: string;
  candidate: RTCIceCandidateInit;
}

export interface RoomUpdatedEvent {
  roomId: string;
  name: string;
  updatedAt: string;
}

export interface RoomDeletedEvent {
  roomId: string;
  roomName: string;
  message: string;
}

export interface RoomErrorEvent {
  ok: false;
  error: string;
}

export interface ChatTypingEvent {
  roomId: string;
  uid: string;
  displayName: string;
  isTyping: boolean;
}

export interface RoomPinnedUpdatedEvent {
  roomId: string;
  pinnedMessage: PinnedMessage | null;
}

export interface RoomActionAck {
  ok: boolean;
  roomId?: string;
  error?: string;
  participants?: RoomParticipant[];
  iceServers?: RTCIceServer[];
  devices?: RoomAvDevices;
  message?: ChatMessage;
}

export interface WebRtcSignalingHandlers {
  onOffer?: (payload: WebRtcOfferEvent) => void;
  onAnswer?: (payload: WebRtcAnswerEvent) => void;
  onIceCandidate?: (payload: WebRtcIceCandidateEvent) => void;
  onAvStateChange?: (payload: RoomAvStateChangeEvent) => void;
}

export interface RoomRealtimeCallbacks {
  onConnected?: (socketId: string) => void;
  onStatusChange?: (status: SocketConnectionStatus, detail?: string) => void;
  onRejoined?: (roomId: string) => void;
  onIceServers?: (iceServers: RTCIceServer[]) => void;
  onParticipants?: (payload: RoomParticipantsEvent) => void;
  onUserJoined?: (payload: RoomUserPresenceEvent) => void;
  onUserLeft?: (payload: RoomUserPresenceEvent) => void;
  onAvStateChange?: (payload: RoomAvStateChangeEvent) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onTyping?: (payload: ChatTypingEvent) => void;
  onPinnedUpdated?: (payload: RoomPinnedUpdatedEvent) => void;
  onRoomUpdated?: (payload: RoomUpdatedEvent) => void;
  onRoomDeleted?: (payload: RoomDeletedEvent) => void;
  onRoomError?: (payload: RoomErrorEvent) => void;
}

export interface RoomRealtimeClient {
  socket: Socket;
  getSocketId: () => string | null;
  updateToken: (nextToken: string) => void;
  setWebRtcHandlers: (handlers: WebRtcSignalingHandlers | null) => void;
  joinRoom: (
    roomId: string,
    displayName?: string,
    ack?: (res: RoomActionAck) => void
  ) => void;
  leaveRoom: (roomId?: string, ack?: (res: RoomActionAck) => void) => void;
  sendChatMessage: (
    payload: { roomId: string; content: string; senderName?: string },
    ack?: (res: RoomActionAck) => void
  ) => void;
  sendTyping: (roomId: string, isTyping: boolean) => void;
  pinMessage: (
    roomId: string,
    message: { id: string; content: string; senderUsername?: string | null } | null,
    ack?: (res: RoomActionAck) => void
  ) => void;
  sendAvStateChange: (roomId: string, devices: RoomAvDevices) => void;
  sendWebRtcOffer: (payload: {
    roomId: string;
    to: string;
    offer: RTCSessionDescriptionInit;
  }) => void;
  sendWebRtcAnswer: (payload: {
    roomId: string;
    to: string;
    answer: RTCSessionDescriptionInit;
  }) => void;
  sendWebRtcIceCandidate: (payload: {
    roomId: string;
    to: string;
    candidate: RTCIceCandidateInit;
  }) => void;
  disconnect: () => void;
}

/**
 * Crea un cliente Socket.IO autenticado con reconexión automática,
 * presencia AV y señalización WebRTC real (TS-02, TS-03, US-09, US-12, US-13).
 */
export function createRoomRealtimeClient(params: {
  token: string;
  roomId: string;
  displayName?: string;
  role?: RoomParticipantRole;
  getCurrentDevices?: () => RoomAvDevices;
  callbacks?: RoomRealtimeCallbacks;
}): RoomRealtimeClient {
  const callbacks = params.callbacks || {};
  let activeRoomId: string | null = params.roomId.trim() || null;
  let activeDisplayName: string | undefined = params.displayName;
  const activeRole: RoomParticipantRole | undefined = params.role;
  let hasJoinedOnce = false;
  let manuallyClosed = false;
  let webrtcHandlers: WebRtcSignalingHandlers | null = null;

  const socket: Socket = io(REALTIME_BASE_URL, {
    auth: { token: params.token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 15000,
    transports: ['websocket', 'polling'],
  });

  const emitJoinActiveRoom = (
    ack?: (res: RoomActionAck) => void,
    isReconnect = false
  ) => {
    if (!activeRoomId || !socket.connected) return;
    const targetRoomId = activeRoomId;
    const devices = params.getCurrentDevices?.() || {
      audio: false,
      video: false,
    };

    socket.emit(
      'join-room',
      {
        roomId: targetRoomId,
        displayName: activeDisplayName,
        role: activeRole,
        devices,
      },
      (res?: RoomActionAck) => {
        if (res?.ok) {
          if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
            callbacks.onIceServers?.(res.iceServers);
          }
          if (Array.isArray(res.participants)) {
            callbacks.onParticipants?.({
              roomId: targetRoomId,
              participants: res.participants,
            });
          }
          if (isReconnect) {
            callbacks.onRejoined?.(targetRoomId);
          }
          hasJoinedOnce = true;
        }
        if (ack && res) {
          ack(res);
        }
      }
    );
  };

  callbacks.onStatusChange?.('connecting');

  socket.on('connect', () => {
    const isReconnect = hasJoinedOnce;
    if (socket.id) {
      callbacks.onConnected?.(socket.id);
    }
    callbacks.onStatusChange?.('connected');
    if (activeRoomId) {
      emitJoinActiveRoom(undefined, isReconnect);
    }
  });

  socket.on('disconnect', (reason) => {
    if (manuallyClosed) {
      callbacks.onStatusChange?.('disconnected');
      return;
    }
    if (reason === 'io server disconnect') {
      callbacks.onStatusChange?.('reconnecting');
      socket.connect();
    } else {
      callbacks.onStatusChange?.('reconnecting');
    }
  });

  socket.io.on('reconnect_attempt', () => {
    if (!manuallyClosed) {
      callbacks.onStatusChange?.('reconnecting');
    }
  });

  socket.on('connect_error', (err) => {
    if (manuallyClosed) return;
    const msg =
      err?.message || 'Error de conexión con el servidor en tiempo real.';
    if (msg.startsWith('UNAUTHORIZED')) {
      callbacks.onStatusChange?.('disconnected', msg);
    } else {
      callbacks.onStatusChange?.('reconnecting', msg);
    }
  });

  socket.on('room:participants', (payload: RoomParticipantsEvent) => {
    callbacks.onParticipants?.(payload);
  });

  socket.on('room:user-joined', (payload: RoomUserPresenceEvent) => {
    callbacks.onUserJoined?.(payload);
  });

  socket.on('room:user-left', (payload: RoomUserPresenceEvent) => {
    callbacks.onUserLeft?.(payload);
  });

  socket.on('room:av-state-change', (payload: RoomAvStateChangeEvent) => {
    callbacks.onAvStateChange?.(payload);
    webrtcHandlers?.onAvStateChange?.(payload);
  });

  socket.on('webrtc:offer', (payload: WebRtcOfferEvent) => {
    webrtcHandlers?.onOffer?.(payload);
  });

  socket.on('webrtc:answer', (payload: WebRtcAnswerEvent) => {
    webrtcHandlers?.onAnswer?.(payload);
  });

  socket.on('webrtc:ice-candidate', (payload: WebRtcIceCandidateEvent) => {
    webrtcHandlers?.onIceCandidate?.(payload);
  });

  socket.on('chat:message', (message: ChatMessage) => {
    callbacks.onChatMessage?.(message);
  });

  socket.on('chat:typing', (payload: ChatTypingEvent) => {
    callbacks.onTyping?.(payload);
  });

  socket.on('room:pinned-updated', (payload: RoomPinnedUpdatedEvent) => {
    callbacks.onPinnedUpdated?.(payload);
  });

  socket.on('room:updated', (payload: RoomUpdatedEvent) => {
    callbacks.onRoomUpdated?.(payload);
  });

  socket.on('room:deleted', (payload: RoomDeletedEvent) => {
    if (payload.roomId === activeRoomId) {
      activeRoomId = null;
    }
    callbacks.onRoomDeleted?.(payload);
  });

  socket.on('room:error', (payload: RoomErrorEvent) => {
    callbacks.onRoomError?.(payload);
  });

  const handlePageUnload = () => {
    if (activeRoomId && socket.connected) {
      socket.emit('leave-room', { roomId: activeRoomId });
    }
    socket.disconnect();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageUnload);
    window.addEventListener('beforeunload', handlePageUnload);
  }

  return {
    socket,
    getSocketId() {
      return socket.id || null;
    },
    updateToken(nextToken: string) {
      socket.auth = { token: nextToken };
    },
    setWebRtcHandlers(handlers) {
      webrtcHandlers = handlers;
    },
    joinRoom(roomId, displayName, ack) {
      activeRoomId = roomId.trim() || null;
      if (displayName !== undefined) {
        activeDisplayName = displayName;
      }
      if (socket.connected) {
        emitJoinActiveRoom(ack, false);
      }
    },
    leaveRoom(roomId, ack) {
      const target = (roomId || activeRoomId || '').trim();
      if (!target) return;
      if (activeRoomId === target) {
        activeRoomId = null;
      }
      if (socket.connected) {
        socket.emit('leave-room', { roomId: target }, (res?: RoomActionAck) => {
          if (ack && res) ack(res);
        });
      }
    },
    sendChatMessage(payload, ack) {
      if (!socket.connected) {
        ack?.({
          ok: false,
          error:
            'No hay conexión activa con la sala. Esperando reconexión...',
        });
        return;
      }
      socket.emit('chat:message', payload, (res?: RoomActionAck) => {
        if (ack && res) ack(res);
      });
    },
    sendTyping(roomId, isTyping) {
      if (!socket.connected) return;
      socket.emit('chat:typing', { roomId, isTyping });
    },
    pinMessage(roomId, message, ack) {
      if (!socket.connected) {
        ack?.({
          ok: false,
          error: 'No hay conexión activa con la sala.',
        });
        return;
      }
      socket.emit(
        'room:pin-message',
        { roomId, message },
        (res?: RoomActionAck) => {
          if (ack && res) ack(res);
        }
      );
    },
    sendAvStateChange(roomId, devices) {
      if (!socket.connected) return;
      socket.emit('room:av-state-change', {
        roomId,
        audio: Boolean(devices.audio),
        video: Boolean(devices.video),
      });
    },
    sendWebRtcOffer(payload) {
      if (!socket.connected) return;
      socket.emit('webrtc:offer', payload);
    },
    sendWebRtcAnswer(payload) {
      if (!socket.connected) return;
      socket.emit('webrtc:answer', payload);
    },
    sendWebRtcIceCandidate(payload) {
      if (!socket.connected) return;
      socket.emit('webrtc:ice-candidate', payload);
    },
    disconnect() {
      manuallyClosed = true;
      webrtcHandlers = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageUnload);
        window.removeEventListener('beforeunload', handlePageUnload);
      }
      if (activeRoomId && socket.connected) {
        socket.emit('leave-room', { roomId: activeRoomId });
      }
      activeRoomId = null;
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
