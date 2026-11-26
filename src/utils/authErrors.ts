import { ApiFieldError } from "../services/api";

export interface MappedAuthError {
  field?: "firstName" | "lastName" | "username" | "email" | "password";
  message: string;
  isInvalidCredentials?: boolean;
}

const VALID_FIELDS = new Set([
  "firstName",
  "lastName",
  "username",
  "email",
  "password",
]);

export function mapAuthError(
  err: unknown,
  context: "login" | "register" | "google"
): MappedAuthError {
  if (err instanceof ApiFieldError) {
    if (err.field && VALID_FIELDS.has(err.field)) {
      return {
        field: err.field as MappedAuthError["field"],
        message: err.message,
      };
    }
    if (context === "login" && err.status === 401) {
      return {
        message: "Correo o contraseña incorrectos",
        isInvalidCredentials: true,
      };
    }
    return {
      message: err.message,
    };
  }

  const fbCode = (err as { code?: string })?.code || "";

  if (context === "google") {
    if (
      fbCode === "auth/popup-closed-by-user" ||
      fbCode === "auth/cancelled-popup-request"
    ) {
      return {
        message:
          "Cerraste la ventana de Google antes de elegir una cuenta. Inténtalo de nuevo cuando quieras.",
      };
    }
    if (fbCode === "auth/popup-blocked") {
      return {
        message:
          "Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.",
      };
    }
    if (
      fbCode === "auth/configuration-not-found" ||
      fbCode === "auth/operation-not-allowed" ||
      fbCode === "auth/unauthorized-domain"
    ) {
      return {
        message:
          "El acceso con Google no está disponible en este momento. Puedes ingresar o registrarte usando tu correo.",
      };
    }
    if (fbCode === "auth/network-request-failed") {
      return {
        message:
          "No pudimos conectarnos con Google. Revisa tu conexión a internet e inténtalo de nuevo.",
      };
    }
    return {
      message:
        "No pudimos completar el acceso con Google en este momento. Revisa tu conexión e inténtalo de nuevo.",
    };
  }

  if (fbCode === "auth/email-already-in-use") {
    return {
      field: "email",
      message: "Este correo ya está registrado. Inicia sesión o usa otro correo.",
    };
  }

  if (fbCode === "auth/weak-password") {
    return {
      field: "password",
      message:
        "La contraseña es muy débil. Usa al menos 8 caracteres con letras y números.",
    };
  }

  if (
    fbCode === "auth/invalid-credential" ||
    fbCode === "auth/wrong-password" ||
    fbCode === "auth/user-not-found"
  ) {
    return {
      message: "Correo o contraseña incorrectos",
      isInvalidCredentials: true,
    };
  }

  if (fbCode === "auth/too-many-requests") {
    return {
      message:
        "Demasiados intentos seguidos. Espera unos minutos antes de volver a intentarlo o recupera tu contraseña.",
    };
  }

  if (fbCode === "auth/network-request-failed") {
    return {
      message:
        "No pudimos conectarnos en este momento. Revisa tu conexión a internet e inténtalo de nuevo.",
    };
  }

  if (fbCode === "auth/user-disabled") {
    return {
      message:
        "Esta cuenta se encuentra deshabilitada temporalmente. Contacta al equipo de StudyRoom si necesitas ayuda.",
    };
  }

  return {
    message:
      context === "login"
        ? "No pudimos iniciar sesión en este momento. Verifica tu conexión e inténtalo de nuevo."
        : "No se pudo completar el registro. Verifica tus datos e inténtalo de nuevo.",
  };
}
