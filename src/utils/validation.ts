export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 60;
export const EMAIL_MAX_LENGTH = 254;
export const AVATAR_URL_MAX_LENGTH = 500;
export const ROOM_NAME_MIN_LENGTH = 3;
export const ROOM_NAME_MAX_LENGTH = 50;

export const ROOM_NAME_HELP_TEXT = `Entre ${ROOM_NAME_MIN_LENGTH} y ${ROOM_NAME_MAX_LENGTH} caracteres (ej. Cálculo Integral — Grupo 2).`;

export const USERNAME_HELP_TEXT =
  "Entre 3 y 20 caracteres: letras, números, puntos (.), guiones (-) o guion bajo (_).";

export const PASSWORD_HELP_TEXT =
  "Mínimo 8 caracteres, combinando letras y al menos un número.";

export interface PasswordRulesStatus {
  hasMinLength: boolean;
  hasLetterAndNumber: boolean;
  isValid: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRulesStatus {
  const hasMinLength = password.length >= 8;
  const hasLetterAndNumber = /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
  return {
    hasMinLength,
    hasLetterAndNumber,
    isValid: hasMinLength && hasLetterAndNumber,
  };
}

export function validateFirstName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Escribe tus nombres para completar tu perfil.";
  }
  if (trimmed.length < NAME_MIN_LENGTH || trimmed.length > NAME_MAX_LENGTH) {
    return `Tus nombres deben tener entre ${NAME_MIN_LENGTH} y ${NAME_MAX_LENGTH} caracteres.`;
  }
  return undefined;
}

export function validateLastName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Escribe tus apellidos para completar tu perfil.";
  }
  if (trimmed.length < NAME_MIN_LENGTH || trimmed.length > NAME_MAX_LENGTH) {
    return `Tus apellidos deben tener entre ${NAME_MIN_LENGTH} y ${NAME_MAX_LENGTH} caracteres.`;
  }
  return undefined;
}

export function validateUsername(
  value: string,
  emptyMessage = "Elige un nombre de usuario único (ej. santi.martinez)."
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return emptyMessage;
  }
  if (trimmed.length < 3 || trimmed.length > 20) {
    return "El nombre de usuario debe tener entre 3 y 20 caracteres.";
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return "Usa solo letras, números, puntos (.), guiones (-) o guion bajo (_), sin espacios.";
  }
  return undefined;
}

export function validateEmail(
  value: string,
  emptyMessage = "Escribe tu correo."
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return emptyMessage;
  }
  if (trimmed.length > EMAIL_MAX_LENGTH || !EMAIL_REGEX.test(trimmed)) {
    return "El formato del correo no es válido. Usa el formato ejemplo@correo.com.";
  }
  return undefined;
}

export function validateAvatarUrl(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length > AVATAR_URL_MAX_LENGTH) {
    return `La URL del avatar no puede superar los ${AVATAR_URL_MAX_LENGTH} caracteres.`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "Ingresa una URL válida que comience con https:// o http://.";
    }
  } catch {
    return "Ingresa una URL válida que comience con https:// o http://.";
  }
  return undefined;
}

export function validatePassword(
  value: string,
  mode: "login" | "register"
): string | undefined {
  if (!value) {
    return mode === "login"
      ? "Escribe tu contraseña para iniciar sesión."
      : "Crea una contraseña de al menos 8 caracteres con letras y números.";
  }
  if (mode === "register") {
    if (value.length < 8) {
      return "La contraseña es muy corta: escribe al menos 8 caracteres.";
    }
    if (!/[a-zA-Z]/.test(value) || !/[0-9]/.test(value)) {
      return "La contraseña es débil: combina letras y al menos un número.";
    }
  }
  return undefined;
}

export function validateRoomName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return `El nombre de la sala es obligatorio. Escribe entre ${ROOM_NAME_MIN_LENGTH} y ${ROOM_NAME_MAX_LENGTH} caracteres.`;
  }
  if (trimmed.length < ROOM_NAME_MIN_LENGTH) {
    return `El nombre de la sala es demasiado corto. Debe tener al menos ${ROOM_NAME_MIN_LENGTH} caracteres.`;
  }
  if (trimmed.length > ROOM_NAME_MAX_LENGTH) {
    return `El nombre de la sala supera la longitud máxima permitida (${ROOM_NAME_MAX_LENGTH} caracteres). Acórtalo para continuar.`;
  }
  return undefined;
}
