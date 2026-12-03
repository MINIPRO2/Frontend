export interface Room {
  id: string;
  name: string;
  hostId: string;
  hostUsername: string;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
  participantIds?: string[];
}

export interface ApiRoomResponse {
  ok: boolean;
  message?: string;
  isHost?: boolean;
  field?: string;
  error?: string;
  code?: string;
  data?: Room;
}

export interface ApiRoomsListResponse {
  ok: boolean;
  error?: string;
  code?: string;
  data?: Room[];
}
