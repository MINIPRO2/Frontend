import { FirestoreStatusResponse } from '../types/status';
import {
  ApiDeleteAccountResponse,
  ApiUserResponse,
  UsernameCheckResponse,
} from '../types/auth';
import {
  ApiDeleteRoomResponse,
  ApiIceServersResponse,
  ApiRoomMessagesResponse,
  ApiRoomResponse,
  ApiRoomsListResponse,
} from '../types/room';
import { REALTIME_BASE_URL } from './realtime';

const PRODUCTION_RENDER_API_URL = 'https://studyroom-backend-api.onrender.com';

function resolveApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    if (window.location.hostname.endsWith('.vercel.app')) {
      return PRODUCTION_RENDER_API_URL;
    }
    if (
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      return `http://${window.location.hostname}:4000`;
    }
  }
  return (envUrl || 'http://localhost:4000').replace(/\/+$/, '');
}

export const API_BASE_URL = resolveApiBaseUrl();

export class ApiFieldError extends Error {
  public readonly field?: string;
  public readonly fields?: Record<string, string>;
  public readonly code?: string;
  public readonly status: number;

  constructor(
    message: string,
    status: number,
    field?: string,
    fields?: Record<string, string>,
    code?: string
  ) {
    super(message);
    this.name = 'ApiFieldError';
    this.status = status;
    this.field = field;
    this.fields = fields;
    this.code = code;
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 35000
): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch {
    throw new ApiFieldError(
      'No se pudo conectar con StudyRoom en este momento. Revisa tu conexión a internet e inténtalo de nuevo.',
      0
    );
  } finally {
    window.clearTimeout(id);
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiFieldError(
      'El servidor devolvió una respuesta inesperada. Inténtalo de nuevo en unos segundos.',
      response.status || 502
    );
  }
}

function validateUsernameFormat(rawUsername: string): string {
  const cleaned = rawUsername.trim();
  if (!cleaned) {
    throw new ApiFieldError(
      'Debes elegir un nombre de usuario único.',
      400,
      'username'
    );
  }
  if (cleaned.length < 3 || cleaned.length > 20) {
    throw new ApiFieldError(
      'El nombre de usuario debe tener entre 3 y 20 caracteres.',
      400,
      'username'
    );
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    throw new ApiFieldError(
      'Usa solo letras, números, puntos (.), guiones (-) o guiones bajos (_), sin espacios.',
      400,
      'username'
    );
  }
  return cleaned;
}

export async function fetchFirestoreStatus(): Promise<FirestoreStatusResponse> {
  const requestOptions: RequestInit = {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  };

  let response = await fetchWithTimeout(
    `${API_BASE_URL}/api/system/status`,
    requestOptions
  );

  // Respaldo de compatibilidad si el servidor remoto aún no despliega la nueva ruta
  if (response.status === 404) {
    response = await fetchWithTimeout(
      `${API_BASE_URL}/api/sprint0/status`,
      requestOptions
    );
  }

  const payload = await parseJsonResponse<FirestoreStatusResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new Error(
      payload.error ||
        'No se pudo consultar el estado de conexión con Cloud Firestore. Inténtalo de nuevo.'
    );
  }

  return payload;
}

export async function checkUsernameAvailabilityApi(
  username: string,
  excludeUid?: string
): Promise<UsernameCheckResponse> {
  const cleaned = validateUsernameFormat(username);
  const params = new URLSearchParams({ username: cleaned });
  if (excludeUid) {
    params.set('excludeUid', excludeUid);
  }

  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/users/check-username?${params.toString()}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );

  const payload = await parseJsonResponse<UsernameCheckResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No se pudo verificar el nombre de usuario.',
      response.status,
      payload.field || 'username'
    );
  }

  return payload;
}

export async function fetchCurrentUserProfileApi(
  idToken: string
): Promise<ApiUserResponse> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/users/me`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No se pudo obtener tu perfil.',
      response.status,
      payload.field
    );
  }

  return payload;
}

export async function registerManualProfileApi(
  idToken: string,
  input: {
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    avatar: string;
  }
): Promise<ApiUserResponse> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/users/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(input),
  });

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible completar el registro.',
      response.status,
      payload.field
    );
  }

  return payload;
}

export async function syncGoogleProfileApi(
  idToken: string,
  input?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    avatar?: string;
  }
): Promise<ApiUserResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/users/google-sync`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(input || {}),
    }
  );

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible sincronizar tu cuenta de Google.',
      response.status,
      payload.field
    );
  }

  return payload;
}

export async function assignUniqueUsernameApi(
  idToken: string,
  input: { username: string; avatar?: string }
): Promise<ApiUserResponse> {
  const cleanedUsername = validateUsernameFormat(input.username);

  const response = await fetchWithTimeout(`${API_BASE_URL}/api/users/username`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      username: cleanedUsername,
      avatar: input.avatar,
    }),
  });

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible guardar el nombre de usuario.',
      response.status,
      payload.field || 'username'
    );
  }

  return payload;
}

export async function updateUserProfileApi(
  idToken: string,
  input: {
    firstName: string;
    lastName: string;
    username: string;
    email: string;
    avatar?: string;
  }
): Promise<ApiUserResponse> {
  const cleanedUsername = validateUsernameFormat(input.username);

  const response = await fetchWithTimeout(`${API_BASE_URL}/api/users/me`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      username: cleanedUsername,
      email: input.email.trim().toLowerCase(),
      avatar: input.avatar?.trim() || '',
    }),
  });

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible actualizar tu perfil.',
      response.status,
      payload.field,
      payload.fields
    );
  }

  return payload;
}

export async function deleteCurrentUserAccountApi(
  idToken: string
): Promise<ApiDeleteAccountResponse> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/users/me`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const payload = await parseJsonResponse<ApiDeleteAccountResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error ||
        'No fue posible eliminar tu cuenta en este momento. Inténtalo de nuevo.',
      response.status,
      undefined,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function fetchMyRoomsApi(
  idToken: string
): Promise<ApiRoomsListResponse> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/rooms`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const payload = await parseJsonResponse<ApiRoomsListResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No se pudieron cargar tus salas de estudio.',
      response.status,
      undefined,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function createRoomApi(
  idToken: string,
  input: { name: string }
): Promise<ApiRoomResponse> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/api/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ name: input.name.trim() }),
  });

  const payload = await parseJsonResponse<ApiRoomResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible crear la sala de estudio.',
      response.status,
      payload.field,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function fetchRoomByIdApi(
  idToken: string,
  roomId: string
): Promise<ApiRoomResponse> {
  const encodedId = encodeURIComponent(roomId.trim());
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/rooms/${encodedId}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  const payload = await parseJsonResponse<ApiRoomResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No pudimos cargar la información de esta sala.',
      response.status,
      payload.field,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function joinRoomApi(
  idToken: string,
  roomId: string
): Promise<ApiRoomResponse> {
  const cleaned = roomId.trim();
  const encodedId = encodeURIComponent(cleaned);
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/rooms/${encodedId}/join`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  const payload = await parseJsonResponse<ApiRoomResponse>(response);

  if (!response.ok || !payload.ok) {
    const defaultError =
      response.status === 404
        ? 'La sala indicada no existe o ha sido eliminada'
        : 'No fue posible unirte a la sala. Inténtalo de nuevo.';
    throw new ApiFieldError(
      response.status === 404
        ? 'La sala indicada no existe o ha sido eliminada'
        : payload.error || defaultError,
      response.status,
      payload.field,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function updateRoomApi(
  idToken: string,
  roomId: string,
  input: { name: string }
): Promise<ApiRoomResponse> {
  const encodedId = encodeURIComponent(roomId.trim());
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/rooms/${encodedId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ name: input.name.trim() }),
    }
  );

  const payload = await parseJsonResponse<ApiRoomResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible actualizar el nombre de la sala.',
      response.status,
      payload.field,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function deleteRoomApi(
  idToken: string,
  roomId: string
): Promise<ApiDeleteRoomResponse> {
  const encodedId = encodeURIComponent(roomId.trim());
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/rooms/${encodedId}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  const payload = await parseJsonResponse<ApiDeleteRoomResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible eliminar la sala.',
      response.status,
      undefined,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function fetchRoomMessagesApi(
  idToken: string,
  roomId: string,
  before?: string,
  limit = 50
): Promise<ApiRoomMessagesResponse> {
  const encodedId = encodeURIComponent(roomId.trim());
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (before && before.trim()) {
    params.set('before', before.trim());
  }

  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/rooms/${encodedId}/messages?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  const payload = await parseJsonResponse<ApiRoomMessagesResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No se pudo cargar el historial del chat.',
      response.status,
      payload.field,
      undefined,
      payload.code
    );
  }

  return payload;
}

export async function fetchIceServersApi(
  idToken: string
): Promise<RTCIceServer[]> {
  const headers: HeadersInit = {
    Accept: 'application/json',
    Authorization: `Bearer ${idToken}`,
  };

  const candidates = [
    `${REALTIME_BASE_URL}/api/ice-servers`,
    `${API_BASE_URL}/api/ice-servers`,
  ];

  for (const url of candidates) {
    try {
      const response = await fetchWithTimeout(
        url,
        { method: 'GET', headers },
        8000
      );
      if (!response.ok) continue;
      const payload = await parseJsonResponse<ApiIceServersResponse>(response);
      if (
        payload.ok &&
        Array.isArray(payload.iceServers) &&
        payload.iceServers.length > 0
      ) {
        return payload.iceServers;
      }
    } catch {
      // Intenta el siguiente endpoint disponible
    }
  }

  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
}

export async function registerViaBackendAuthApi(input: {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  avatar: string;
}): Promise<ApiUserResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/users/auth/register`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
    }
  );

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'No fue posible completar el registro.',
      response.status,
      payload.field
    );
  }

  return payload;
}

export async function loginViaBackendAuthApi(input: {
  email: string;
  password: string;
}): Promise<ApiUserResponse> {
  const response = await fetchWithTimeout(
    `${API_BASE_URL}/api/users/auth/login`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
    }
  );

  const payload = await parseJsonResponse<ApiUserResponse>(response);

  if (!response.ok || !payload.ok) {
    throw new ApiFieldError(
      payload.error || 'Correo o contraseña incorrectos',
      response.status,
      payload.field
    );
  }

  return payload;
}
