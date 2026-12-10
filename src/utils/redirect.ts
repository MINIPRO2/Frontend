export const REDIRECT_AFTER_LOGIN_KEY = "studyroom_redirect_after_login";

function isSafeInternalRoomRedirect(path: string | null): path is string {
  if (!path) return false;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (
    trimmed === "/login" ||
    trimmed === "/register" ||
    trimmed === "/completar-username"
  ) {
    return false;
  }
  return true;
}

export function saveRedirectAfterLogin(path: string): void {
  if (!isSafeInternalRoomRedirect(path)) return;
  try {
    sessionStorage.setItem(REDIRECT_AFTER_LOGIN_KEY, path);
  } catch {
    // Ignora si sessionStorage no está disponible
  }
}

export function getRedirectAfterLogin(): string | null {
  try {
    const stored = sessionStorage.getItem(REDIRECT_AFTER_LOGIN_KEY);
    return isSafeInternalRoomRedirect(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function consumeRedirectAfterLogin(): string | null {
  try {
    const stored = sessionStorage.getItem(REDIRECT_AFTER_LOGIN_KEY);
    sessionStorage.removeItem(REDIRECT_AFTER_LOGIN_KEY);
    return isSafeInternalRoomRedirect(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function clearRedirectAfterLogin(): void {
  try {
    sessionStorage.removeItem(REDIRECT_AFTER_LOGIN_KEY);
  } catch {
    // Ignora errores de almacenamiento
  }
}
