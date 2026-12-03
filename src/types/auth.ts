export interface UserProfile {
  uid: string;
  firstName: string;
  lastName: string;
  username: string | null;
  usernameLower?: string | null;
  email: string;
  avatar: string;
  provider: 'password' | 'google';
  requiresUsername: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiUserResponse {
  ok: boolean;
  message?: string;
  token?: string;
  code?: string;
  requiresUsername?: boolean;
  requiresRegistration?: boolean;
  field?: string;
  fields?: Record<string, string>;
  error?: string;
  data?: UserProfile;
}

export interface ApiDeleteAccountResponse {
  ok: boolean;
  message?: string;
  code?: string;
  error?: string;
  summary?: {
    usernameReleased: string | null;
    deletedRoomsCount: number;
    anonymizedMessagesCount: number;
  };
}

export interface UsernameCheckResponse {
  ok: boolean;
  available?: boolean;
  username?: string;
  message?: string;
  field?: string;
  error?: string;
}
