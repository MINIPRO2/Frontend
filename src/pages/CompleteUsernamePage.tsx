import { FormEvent, useState } from "react";
import {
  ApiFieldError,
  assignUniqueUsernameApi,
  checkUsernameAvailabilityApi,
} from "../services/api";
import { UserProfile } from "../types/auth";
import { consumeRedirectAfterLogin } from "../utils/redirect";
import { USERNAME_HELP_TEXT, validateUsername } from "../utils/validation";
import { AuthLayout } from "../components/layout/AuthLayout";
import { AvatarBadgeContent, isAvatarUrl } from "../components/ui/AvatarBadge";
import {
  AVATAR_OPTIONS,
  AvatarSelector,
  GOOGLE_PHOTO_AVATAR_ID,
  resolveAvatarValue,
} from "../components/ui/AvatarSelector";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { TextField } from "../components/ui/TextField";

export function CompleteUsernamePage({
  user,
  token,
  onProfileUpdated,
  onLogout,
  navigateTo,
}: {
  user: UserProfile;
  token: string;
  onProfileUpdated: (profile: UserProfile, flashMessage?: string) => void;
  onLogout: () => void;
  navigateTo: (path: string) => void;
}) {
  const [username, setUsername] = useState("");
  const googlePhotoUrl = isAvatarUrl(user.avatar) ? user.avatar : null;
  const isPresetAvatar = AVATAR_OPTIONS.some((opt) => opt.id === user.avatar);
  const [avatarChoice, setAvatarChoice] = useState(
    googlePhotoUrl
      ? GOOGLE_PHOTO_AVATAR_ID
      : isPresetAvatar
        ? user.avatar
        : "INI"
  );
  const [error, setError] = useState("");
  const [availableNotice, setAvailableNotice] = useState("");
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [loading, setLoading] = useState(false);

  const initials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0) || "G"}`.toUpperCase() ||
    "SR";
  const resolvedAvatar = resolveAvatarValue(
    avatarChoice,
    initials,
    googlePhotoUrl
  );

  const verifyUsernameOnBlur = async () => {
    const trimmed = username.trim();
    if (!trimmed) return;

    const formatErr = validateUsername(
      trimmed,
      "Debes elegir un nombre de usuario antes de entrar a tu panel."
    );
    if (formatErr) {
      setError(formatErr);
      setAvailableNotice("");
      return;
    }

    setCheckingUsername(true);
    setAvailableNotice("");
    try {
      const check = await checkUsernameAvailabilityApi(trimmed, user.uid);
      if (!check.available) {
        setError(
          check.message ||
            "Este nombre de usuario ya está ocupado. Elige otro diferente."
        );
      } else {
        setError("");
        setAvailableNotice("Nombre de usuario disponible.");
      }
    } catch (err) {
      if (err instanceof ApiFieldError) {
        setError(err.message);
      }
    } finally {
      setCheckingUsername(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setAvailableNotice("");

    const validationErr = validateUsername(
      username,
      "Debes elegir un nombre de usuario antes de entrar a tu panel."
    );
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setLoading(true);
    try {
      const res = await assignUniqueUsernameApi(token, {
        username: username.trim(),
        avatar: resolvedAvatar,
      });
      if (res.data) {
        const postAuthTarget = consumeRedirectAfterLogin() || "/dashboard";
        onProfileUpdated(
          res.data,
          "¡Nombre de usuario guardado! Tu perfil está listo."
        );
        navigateTo(postAuthTarget);
      }
    } catch (err) {
      if (err instanceof ApiFieldError) {
        setError(err.message);
      } else {
        setError(
          "No se pudo guardar el nombre de usuario. Inténtalo de nuevo."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout footerText="StudyRoom — Salón de Estudio Colaborativo en Tiempo Real">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-3 grid size-12 overflow-hidden place-items-center rounded-2xl bg-indigo-500 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25">
          <AvatarBadgeContent avatar={resolvedAvatar} fallback={initials} />
        </span>
        <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.18em] text-indigo-400">
          Configura tu perfil
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Elige tu nombre de usuario
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          ¡Hola, <strong className="text-slate-200">{user.firstName}</strong>!
          Para identificarte en las salas de estudio, elige un nombre de usuario
          único antes de continuar.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <TextField
          id="google-username-input"
          label="Nombre de usuario"
          type="text"
          icon="user"
          autoFocus
          autoComplete="username"
          required
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            if (error) setError("");
            if (availableNotice) setAvailableNotice("");
          }}
          onBlur={verifyUsernameOnBlur}
          placeholder="Ej. juan.esteban"
          helpText={USERNAME_HELP_TEXT}
          error={error}
          containerClassName="mb-5"
          statusMessage={
            <>
              {checkingUsername && (
                <p
                  role="status"
                  className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
                >
                  <Spinner tone="brand" />
                  Verificando disponibilidad...
                </p>
              )}
              {availableNotice && !error && (
                <p
                  role="status"
                  className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-300"
                >
                  <Icon name="checkCircle" size={15} />
                  {availableNotice}
                </p>
              )}
            </>
          }
        />

        <AvatarSelector
          value={avatarChoice}
          onChange={setAvatarChoice}
          initials={initials}
          googlePhotoUrl={googlePhotoUrl}
          legend="Elige tu avatar"
          className="mb-6"
        />

        <Button
          type="submit"
          variant="primary"
          fullWidth
          loading={loading}
          loadingText="Guardando tu nombre de usuario..."
        >
          Guardar y entrar al panel <Icon name="arrow" size={18} />
        </Button>
      </form>

      <div className="mt-5 text-center">
        <Button
          variant="link"
          onClick={onLogout}
          className="text-slate-400 decoration-slate-400/60 hover:text-indigo-300"
        >
          Cancelar y usar otra cuenta
        </Button>
      </div>
    </AuthLayout>
  );
}
