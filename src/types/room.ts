export interface PinnedMessage {
  id: string;
  content: string;
  senderUsername: string | null;
  pinnedBy: string;
  pinnedAt: string;
}

export interface RoomMemberProfile {
  uid: string;
  firstName: string;
  lastName: string;
  fullName: string;
  username: string | null;
  avatar: string | null;
  isHost: boolean;
}

export interface Room {
  id: string;
  name: string;
  hostId: string;
  hostUsername: string;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  participantIds?: string[];
  pinnedMessage?: PinnedMessage | null;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string | null;
  senderUsername: string | null;
  senderAvatar: string | null;
  senderName?: string | null;
  content: string;
  createdAt: string;
  authorDeleted?: boolean;
}

export interface RoomAvDevices {
  audio: boolean;
  video: boolean;
}

export type RoomParticipantRole = 'Anfitrión' | 'Invitado';

export type RemotePeerConnectionStatus = 'connecting' | 'connected' | 'failed';

export interface RoomParticipant {
  socketId: string;
  userId?: string;
  uid: string;
  username: string | null;
  name: string | null;
  displayName: string;
  avatar: string | null;
  picture: string | null;
  role?: RoomParticipantRole;
  isHost?: boolean;
  devices?: RoomAvDevices;
}

export interface ApiIceServersResponse {
  ok: boolean;
  iceServers?: RTCIceServer[];
  hasTurn?: boolean;
  error?: string;
}

export interface ApiRoomResponse {
  ok: boolean;
  message?: string;
  isHost?: boolean;
  field?: string;
  error?: string;
  code?: string;
  data?: Room;
  members?: RoomMemberProfile[];
}

export interface ApiRoomsListResponse {
  ok: boolean;
  error?: string;
  code?: string;
  data?: Room[];
}

export interface ApiDeleteRoomResponse {
  ok: boolean;
  message?: string;
  deletedMessagesCount?: number;
  error?: string;
  code?: string;
}

export interface ApiRoomMessagesResponse {
  ok: boolean;
  data?: ChatMessage[];
  hasMore?: boolean;
  error?: string;
  field?: string;
  code?: string;
}
