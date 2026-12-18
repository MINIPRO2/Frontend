import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ApiFieldError,
  checkUsernameAvailabilityApi,
  deleteCurrentUserAccountApi,
  fetchCurrentUserProfileApi,
  updateUserProfileApi,
} from "../services/api";
import { getFirebaseClientAuth } from "../services/firebase";
import { UserProfile } from "../types/auth";
import {
  USERNAME_HELP_TEXT,
  validateAvatarUrl,
  validateEmail,
  validateFirstName,
  validateLastName,
  validateUsername,
} from "../utils/validation";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { Alert } from "../components/ui/Alert";
import { AvatarBadgeContent, isAvatarUrl } from "../components/ui/AvatarBadge";
import {
  AVATAR_OPTIONS,
  AvatarSelector,
  GOOGLE_PHOTO_AVATAR_ID,
  resolveAvatarValue,
} from "../components/ui/AvatarSelector";
import { Button } from "../components/ui/Button";
import { ConfirmModal } from "../components/ui/ConfirmModal";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { TextField } from "../components/ui/TextField";
import { Toast } from "../components/ui/Toast";

type LoadState = "loading" | "ready" | "error";

type ProfileFieldErrors = {
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  avatar?: string;
};

const CUSTOM_URL_AVATAR_ID = "CUSTOM_URL";

function isGooglePhotoUrl(url?: string | null): boolean {
  return Boolean(
    url && isAvatarUrl(url) && /googleusercontent\.com/i.test(url)
  );
}

function deriveAvatarFormState(profile: UserProfile): {
  avatarChoice: string;
  customAvatarUrl: string;
  googlePhotoUrl: string | null;
} {
  const rawAvatar = (profile.avatar || "").trim();
  if (isGooglePhotoUrl(rawAvatar)) {
    return {
      avatarChoice: GOOGLE_PHOTO_AVATAR_ID,
      customAvatarUrl: "",
      googlePhotoUrl: rawAvatar,
    };
  }
  if (isAvatarUrl(rawAvatar)) {
    return {
      avatarChoice: CUSTOM_URL_AVATAR_ID,
      customAvatarUrl: rawAvatar,
      googlePhotoUrl: null,
    };
  }
  const isPreset = AVATAR_OPTIONS.some((opt) => opt.id === rawAvatar);
  return {
    avatarChoice: isPreset ? rawAvatar : "INI",
    customAvatarUrl: "",
    googlePhotoUrl: null,
  };
}

function describeAvatarLabel(avatar?: string | null): string {
  const trimmed = (avatar || "").trim();
  if (isGooglePhotoUrl(trimmed)) return "Foto de cuenta de Google";
  if (isAvatarUrl(trimmed)) return "Imagen personalizada (URL)";
  const preset = AVATAR_OPTIONS.find((opt) => opt.id === trimmed);
  if (preset) return `${preset.label} (${preset.badge})`;
  return "Iniciales del estudiante";
}

function ProfileSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Cargando datos de tu perfil"
      className="space-y-6"
    >
      <span className="sr-only">
        Cargando los datos de tu perfil desde el servidor...
      </span>

      <div
        aria-hidden="true"
        className="animate-pulse rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="size-16 shrink-0 rounded-2xl bg-slate-700/90" />
            <div className="space-y-2.5">
              <div className="h-3.5 w-24 rounded-full bg-slate-700/90" />
              <div className="h-7 w-52 rounded-lg bg-slate-700/90" />
              <div className="h-4 w-64 max-w-full rounded-lg bg-slate-700/75" />
            </div>
          </div>
          <div className="h-12 w-full rounded-xl bg-slate-700/80 sm:w-40" />
        </div>
      </div>

      <div
        aria-hidden="true"
        className="animate-pulse rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
      >
        <div className="mb-6 space-y-2">
          <div className="h-5 w-44 rounded-lg bg-slate-700/90" />
          <div className="h-3.5 w-72 max-w-full rounded-lg bg-slate-700/70" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="rounded-2xl border border-slate-700/70 bg-white/80 p-4"
            >
              <div className="mb-2 h-3 w-24 rounded bg-slate-700/80" />
              <div className="h-5 w-40 rounded bg-slate-700/90" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProfilePage({
  user,
  token,
  onProfileUpdated,
  onAccountDeleted,
  onSessionExpired,
  navigateTo,
  onLogout,
}: {
  user: UserProfile;
  token: string;
  onProfileUpdated: (
    profile: UserProfile,
    flashMessage?: string,
    refreshedToken?: string
  ) => void;
  onAccountDeleted: () => Promise<void> | void;
  onSessionExpired: () => void;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [savedProfile, setSavedProfile] = useState<UserProfile>(user);

  const [isEditing, setIsEditing] = useState(false);
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [username, setUsername] = useState(user.username || "");
  const [email, setEmail] = useState(user.email);
  const [avatarChoice, setAvatarChoice] = useState("INI");
  const [customAvatarUrl, setCustomAvatarUrl] = useState("");
  const [googlePhotoUrl, setGooglePhotoUrl] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailableMsg, setUsernameAvailableMsg] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [politeAnnouncement, setPoliteAnnouncement] = useState("");

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [requiresRecentLogin, setRequiresRecentLogin] = useState(false);

  const editButtonRef = useRef<HTMLButtonElement>(null);
  const firstNameInputRef = useRef<HTMLInputElement>(null);
  const deleteAccountBtnRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncFormWithProfile = useCallback((profile: UserProfile) => {
    setFirstName(profile.firstName || "");
    setLastName(profile.lastName || "");
    setUsername(profile.username || "");
    setEmail(profile.email || "");
    const avatarState = deriveAvatarFormState(profile);
    setAvatarChoice(avatarState.avatarChoice);
    setCustomAvatarUrl(avatarState.customAvatarUrl);
    setGooglePhotoUrl((prev) => avatarState.googlePhotoUrl || prev);
  }, []);

  const loadProfile = useCallback(async () => {
    setLoadState("loading");
    setLoadError("");
    try {
      const response = await fetchCurrentUserProfileApi(tokenRef.current);
      if (!mountedRef.current) return;
      if (response.data) {
        setSavedProfile(response.data);
        syncFormWithProfile(response.data);
        onProfileUpdated(response.data);
        setLoadState("ready");
      } else {
        setLoadError("No fue posible obtener los datos de tu perfil.");
        setLoadState("error");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "No pudimos cargar tu perfil en este momento. Revisa tu conexión e inténtalo de nuevo.";
      setLoadError(message);
      setLoadState("error");
    }
  }, [syncFormWithProfile, onProfileUpdated, onSessionExpired]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const clearFieldError = (field: keyof ProfileFieldErrors) => {
    setSaveError("");
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      return { ...prev, [field]: undefined };
    });
  };

  const handleStartEdit = () => {
    syncFormWithProfile(savedProfile);
    setFieldErrors({});
    setSaveError("");
    setUsernameAvailableMsg("");
    setToastMessage("");
    setPoliteAnnouncement("");
    setIsEditing(true);
    window.requestAnimationFrame(() => {
      firstNameInputRef.current?.focus();
    });
  };

  const handleCancelEdit = useCallback(() => {
    if (saving) return;
    syncFormWithProfile(savedProfile);
    setFieldErrors({});
    setSaveError("");
    setUsernameAvailableMsg("");
    setCheckingUsername(false);
    setIsEditing(false);
    setPoliteAnnouncement(
      "Edición cancelada. Se descartaron los cambios y se restauraron tus datos guardados."
    );
    window.requestAnimationFrame(() => {
      editButtonRef.current?.focus();
    });
  }, [saving, savedProfile, syncFormWithProfile]);

  useEffect(() => {
    if (!isEditing || deleteModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault();
        handleCancelEdit();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isEditing, deleteModalOpen, saving, handleCancelEdit]);

  const computedInitials =
    `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase() ||
    `${savedProfile.firstName.charAt(0)}${savedProfile.lastName.charAt(0)}`.toUpperCase() ||
    "SR";

  const resolvedDraftAvatar =
    avatarChoice === CUSTOM_URL_AVATAR_ID && customAvatarUrl.trim()
      ? customAvatarUrl.trim()
      : resolveAvatarValue(avatarChoice, computedInitials, googlePhotoUrl);

  const savedInitials =
    `${savedProfile.firstName.charAt(0)}${savedProfile.lastName.charAt(0)}`.toUpperCase() ||
    "SR";

  const displayedFirstName = isEditing ? firstName.trim() : savedProfile.firstName;
  const displayedLastName = isEditing ? lastName.trim() : savedProfile.lastName;
  const displayedFullName =
    `${displayedFirstName} ${displayedLastName}`.trim() || "Estudiante";
  const displayedUsername = isEditing
    ? username.trim()
    : savedProfile.username || "";
  const displayedEmail = isEditing ? email.trim() : savedProfile.email;
  const displayedAvatar = isEditing
    ? resolvedDraftAvatar
    : savedProfile.avatar;

  const hasUnsavedChanges =
    isEditing &&
    (firstName.trim() !== (savedProfile.firstName || "").trim() ||
      lastName.trim() !== (savedProfile.lastName || "").trim() ||
      username.trim() !== (savedProfile.username || "").trim() ||
      email.trim().toLowerCase() !==
        (savedProfile.email || "").trim().toLowerCase() ||
      resolvedDraftAvatar !== (savedProfile.avatar || "").trim());

  const handleUsernameBlur = async () => {
    const trimmed = username.trim();
    if (!trimmed) {
      setFieldErrors((prev) => ({
        ...prev,
        username: validateUsername(trimmed),
      }));
      setUsernameAvailableMsg("");
      return;
    }

    const formatErr = validateUsername(trimmed);
    if (formatErr) {
      setFieldErrors((prev) => ({ ...prev, username: formatErr }));
      setUsernameAvailableMsg("");
      return;
    }

    const currentSavedLower = (
      savedProfile.usernameLower ||
      savedProfile.username ||
      ""
    )
      .trim()
      .toLowerCase();

    if (trimmed.toLowerCase() === currentSavedLower) {
      setFieldErrors((prev) => ({ ...prev, username: undefined }));
      setUsernameAvailableMsg("");
      return;
    }

    setCheckingUsername(true);
    setUsernameAvailableMsg("");
    try {
      const check = await checkUsernameAvailabilityApi(
        trimmed,
        savedProfile.uid
      );
      if (!mountedRef.current) return;
      if (!check.available) {
        setFieldErrors((prev) => ({
          ...prev,
          username:
            check.message ||
            "Este nombre de usuario ya está ocupado. Elige otro diferente.",
        }));
      } else {
        setFieldErrors((prev) => ({ ...prev, username: undefined }));
        setUsernameAvailableMsg("Nombre de usuario disponible.");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiFieldError && err.field === "username") {
        setFieldErrors((prev) => ({ ...prev, username: err.message }));
      }
    } finally {
      if (mountedRef.current) {
        setCheckingUsername(false);
      }
    }
  };

  const handleEmailBlur = () => {
    const emailErr = validateEmail(
      email,
      "Por favor ingresa tu correo electrónico."
    );
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: emailErr }));
    }
  };

  const validateAllFields = (): boolean => {
    const errors: ProfileFieldErrors = {};

    const firstErr = validateFirstName(firstName);
    if (firstErr) errors.firstName = firstErr;

    const lastErr = validateLastName(lastName);
    if (lastErr) errors.lastName = lastErr;

    const usernameErr = validateUsername(username);
    if (usernameErr) errors.username = usernameErr;

    const emailErr = validateEmail(
      email,
      "Por favor ingresa tu correo electrónico."
    );
    if (emailErr) errors.email = emailErr;

    if (customAvatarUrl.trim()) {
      const avatarErr = validateAvatarUrl(customAvatarUrl);
      if (avatarErr) errors.avatar = avatarErr;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const executeSave = async () => {
    setSaveError("");
    setPoliteAnnouncement("");

    if (!validateAllFields()) {
      return;
    }

    setSaving(true);
    try {
      const response = await updateUserProfileApi(tokenRef.current, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim(),
        email: email.trim().toLowerCase(),
        avatar: resolvedDraftAvatar,
      });

      if (!mountedRef.current) return;

      if (response.data) {
        setSavedProfile(response.data);
        syncFormWithProfile(response.data);
        onProfileUpdated(response.data, undefined, response.token);
        setFieldErrors({});
        setSaveError("");
        setUsernameAvailableMsg("");
        setIsEditing(false);
        setToastMessage("Perfil actualizado correctamente");
        window.requestAnimationFrame(() => {
          editButtonRef.current?.focus();
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;

      if (err instanceof ApiFieldError) {
        if (err.status === 401) {
          onSessionExpired();
          return;
        }

        if (err.fields && Object.keys(err.fields).length > 0) {
          const mappedErrors: ProfileFieldErrors = {};
          if (err.fields.firstName) mappedErrors.firstName = err.fields.firstName;
          if (err.fields.lastName) mappedErrors.lastName = err.fields.lastName;
          if (err.fields.username) mappedErrors.username = err.fields.username;
          if (err.fields.email) mappedErrors.email = err.fields.email;
          if (err.fields.avatar) mappedErrors.avatar = err.fields.avatar;

          if (Object.keys(mappedErrors).length > 0) {
            setFieldErrors(mappedErrors);
            if (mappedErrors.username) setUsernameAvailableMsg("");
            return;
          }
        }

        if (
          err.field === "firstName" ||
          err.field === "lastName" ||
          err.field === "username" ||
          err.field === "email" ||
          err.field === "avatar"
        ) {
          setFieldErrors((prev) => ({
            ...prev,
            [err.field!]: err.message,
          }));
          if (err.field === "username") {
            setUsernameAvailableMsg("");
          }
          return;
        }

        setSaveError(err.message);
        return;
      }

      setSaveError(
        "No pudimos guardar los cambios en este momento. Inténtalo de nuevo sin perder lo escrito."
      );
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void executeSave();
  };

  const handleOpenDeleteModal = () => {
    setDeleteError("");
    setRequiresRecentLogin(false);
    setDeleteModalOpen(true);
  };

  const handleCloseDeleteModal = useCallback(() => {
    if (deletingAccount) return;
    setDeleteModalOpen(false);
    setDeleteError("");
    setRequiresRecentLogin(false);
  }, [deletingAccount]);

  const handleConfirmDeleteAccount = async () => {
    setDeleteError("");
    setRequiresRecentLogin(false);
    setDeletingAccount(true);

    try {
      let activeToken = tokenRef.current;
      const fbAuth = getFirebaseClientAuth();
      if (fbAuth?.currentUser && !activeToken.startsWith("sr1.")) {
        try {
          const freshToken = await fbAuth.currentUser.getIdToken();
          if (freshToken) {
            activeToken = freshToken;
          }
        } catch (tokenErr: unknown) {
          const tokenCode = (tokenErr as { code?: string })?.code || "";
          if (tokenCode === "auth/requires-recent-login") {
            throw tokenErr;
          }
        }
      }

      await deleteCurrentUserAccountApi(activeToken);
      await onAccountDeleted();
    } catch (err: unknown) {
      if (!mountedRef.current) return;

      const errCode =
        err instanceof ApiFieldError
          ? err.code || ""
          : (err as { code?: string })?.code || "";
      const isReauthError =
        errCode === "auth/requires-recent-login" ||
        errCode === "auth/id-token-expired" ||
        errCode === "auth/id-token-revoked" ||
        (err instanceof ApiFieldError && err.status === 401);

      if (isReauthError) {
        setRequiresRecentLogin(true);
        setDeleteError(
          "Por seguridad, debes confirmar tu sesión recientemente. Cierra sesión y vuelve a ingresar antes de eliminar tu cuenta."
        );
      } else if (err instanceof Error && err.message) {
        setDeleteError(err.message);
      } else {
        setDeleteError(
          "No pudimos eliminar tu cuenta en este momento. Revisa tu conexión e inténtalo de nuevo."
        );
      }
    } finally {
      if (mountedRef.current) {
        setDeletingAccount(false);
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500/40">
      <PostLoginHeader
        currentPath="/perfil"
        user={savedProfile}
        navigateTo={navigateTo}
        onLogout={onLogout}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 pb-16 pt-6 focus:outline-none sm:px-6 lg:px-8 lg:pt-10"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <a
              href="/dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("/dashboard");
              }}
              className="app-focus mb-2 inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-xs font-bold text-indigo-300 transition hover:text-indigo-400"
            >
              <Icon name="arrowLeft" size={15} />
              Volver al panel
            </a>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Mi Perfil
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Consulta y mantén actualizados tus datos personales en StudyRoom.
            </p>
          </div>
        </div>

        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {politeAnnouncement}
        </div>

        {loadState === "loading" && <ProfileSkeleton />}

        {loadState === "error" && (
          <section
            aria-labelledby="profile-load-error-heading"
            className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
          >
            <h2
              id="profile-load-error-heading"
              className="mb-3 text-lg font-extrabold text-white"
            >
              No pudimos cargar tu perfil
            </h2>
            <Alert variant="error" className="mb-5">
              {loadError}
            </Alert>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button variant="primary" onClick={() => void loadProfile()}>
                <Icon name="refresh" size={17} />
                Reintentar
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigateTo("/dashboard")}
              >
                <Icon name="arrowLeft" size={17} />
                Volver al panel
              </Button>
            </div>
          </section>
        )}

        {loadState === "ready" && (
          <div className="space-y-6">
            <section
              aria-labelledby="profile-summary-heading"
              className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
            >
              <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-4">
                  <span
                    className="grid size-16 shrink-0 overflow-hidden place-items-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-600 text-xl font-extrabold text-white shadow-lg shadow-indigo-500/25"
                    aria-hidden="true"
                  >
                    <AvatarBadgeContent
                      avatar={displayedAvatar}
                      fallback={isEditing ? computedInitials : savedInitials}
                    />
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                        <Icon name="shield" size={12} />
                        {savedProfile.provider === "google"
                          ? "Cuenta con Google"
                          : "Cuenta con correo"}
                      </span>
                      {isEditing && hasUnsavedChanges && (
                        <span className="inline-flex items-center rounded-full border border-indigo-400/40 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-300">
                          Cambios sin guardar
                        </span>
                      )}
                    </div>
                    <h2
                      id="profile-summary-heading"
                      className="mt-1 truncate text-xl font-extrabold tracking-tight text-white sm:text-2xl"
                    >
                      {displayedFullName}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-400">
                      {displayedUsername && (
                        <span className="font-bold text-indigo-300">
                          @{displayedUsername}
                        </span>
                      )}
                      {displayedUsername && displayedEmail && (
                        <span aria-hidden="true">•</span>
                      )}
                      <span className="break-all">{displayedEmail}</span>
                    </div>
                  </div>
                </div>

                {!isEditing && (
                  <button
                    ref={editButtonRef}
                    type="button"
                    onClick={handleStartEdit}
                    className="app-focus inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2.5 rounded-xl bg-indigo-500 px-5 text-sm font-bold text-white shadow-lg shadow-indigo-950/20 transition hover:bg-indigo-400 active:scale-[.99] sm:w-auto"
                  >
                    <Icon name="edit" size={17} />
                    Editar perfil
                  </button>
                )}
              </div>
            </section>

            {!isEditing ? (
              <section
                aria-labelledby="profile-details-heading"
                className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
              >
                <div className="mb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-400">
                    Datos personales
                  </p>
                  <h2
                    id="profile-details-heading"
                    className="mt-1 text-lg font-extrabold text-white sm:text-xl"
                  >
                    Información guardada
                  </h2>
                </div>

                <dl className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Nombres
                    </dt>
                    <dd className="mt-1 text-base font-bold text-slate-100">
                      {savedProfile.firstName || "Sin definir"}
                    </dd>
                  </div>

                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Apellidos
                    </dt>
                    <dd className="mt-1 text-base font-bold text-slate-100">
                      {savedProfile.lastName || "Sin definir"}
                    </dd>
                  </div>

                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Nombre de usuario
                    </dt>
                    <dd className="mt-1 text-base font-bold text-indigo-300">
                      {savedProfile.username
                        ? `@${savedProfile.username}`
                        : "Sin definir"}
                    </dd>
                  </div>

                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Correo electrónico
                    </dt>
                    <dd className="mt-1 break-all text-base font-bold text-slate-100">
                      {savedProfile.email}
                    </dd>
                  </div>

                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Avatar seleccionado
                    </dt>
                    <dd className="mt-1.5 flex items-center gap-2.5 text-sm font-bold text-slate-100">
                      <span
                        className="grid size-8 shrink-0 overflow-hidden place-items-center rounded-lg bg-gradient-to-br from-indigo-400 to-violet-600 text-xs font-bold text-white"
                        aria-hidden="true"
                      >
                        <AvatarBadgeContent
                          avatar={savedProfile.avatar}
                          fallback={savedInitials}
                        />
                      </span>
                      <span>{describeAvatarLabel(savedProfile.avatar)}</span>
                    </dd>
                  </div>

                  <div className="rounded-2xl border border-slate-700/80 bg-white p-4 shadow-sm">
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Método de acceso
                    </dt>
                    <dd className="mt-1 text-base font-bold text-slate-100">
                      {savedProfile.provider === "google"
                        ? "Google"
                        : "Correo y contraseña"}
                    </dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section
                aria-labelledby="profile-edit-heading"
                className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
              >
                <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-400">
                      Modo edición
                    </p>
                    <h2
                      id="profile-edit-heading"
                      className="mt-1 text-lg font-extrabold text-white sm:text-xl"
                    >
                      Editar información personal
                    </h2>
                    <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                      Actualiza tus datos y guarda los cambios. Puedes presionar{" "}
                      <kbd className="rounded border border-slate-600 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-200">
                        Esc
                      </kbd>{" "}
                      o seleccionar «Cancelar» para descartar cambios.
                    </p>
                  </div>
                </div>

                {saveError && (
                  <Alert variant="error" className="mb-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <span>{saveError}</span>
                      <Button
                        variant="secondary"
                        disabled={saving}
                        onClick={() => void executeSave()}
                        className="min-h-10 shrink-0 px-3.5 text-xs"
                      >
                        <Icon name="refresh" size={15} />
                        Reintentar
                      </Button>
                    </div>
                  </Alert>
                )}

                <form
                  onSubmit={handleSubmit}
                  noValidate
                  aria-busy={saving}
                  className="space-y-5"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="profile-firstName"
                      name="firstName"
                      label="Nombres"
                      type="text"
                      autoComplete="given-name"
                      required
                      maxLength={60}
                      disabled={saving}
                      inputRef={firstNameInputRef}
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        clearFieldError("firstName");
                      }}
                      placeholder="Ej. Santiago"
                      error={fieldErrors.firstName}
                    />

                    <TextField
                      id="profile-lastName"
                      name="lastName"
                      label="Apellidos"
                      type="text"
                      autoComplete="family-name"
                      required
                      maxLength={60}
                      disabled={saving}
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value);
                        clearFieldError("lastName");
                      }}
                      placeholder="Ej. Martínez"
                      error={fieldErrors.lastName}
                    />
                  </div>

                  <TextField
                    id="profile-username"
                    name="username"
                    label="Nombre de usuario"
                    type="text"
                    icon="user"
                    autoComplete="username"
                    required
                    maxLength={20}
                    disabled={saving}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setUsernameAvailableMsg("");
                      clearFieldError("username");
                    }}
                    onBlur={() => void handleUsernameBlur()}
                    placeholder="Ej. santi.martinez"
                    helpText={USERNAME_HELP_TEXT}
                    error={fieldErrors.username}
                    statusMessage={
                      <>
                        {checkingUsername && (
                          <p
                            role="status"
                            aria-live="polite"
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
                          >
                            <Spinner tone="brand" />
                            Verificando disponibilidad...
                          </p>
                        )}
                        {usernameAvailableMsg && !fieldErrors.username && (
                          <p
                            role="status"
                            aria-live="polite"
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-300"
                          >
                            <Icon name="checkCircle" size={15} />
                            {usernameAvailableMsg}
                          </p>
                        )}
                      </>
                    }
                  />

                  <TextField
                    id="profile-email"
                    name="email"
                    label="Correo electrónico"
                    type="email"
                    icon="mail"
                    autoComplete="email"
                    required
                    maxLength={254}
                    disabled={saving}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    onBlur={handleEmailBlur}
                    placeholder="ejemplo@correo.com"
                    error={fieldErrors.email}
                  />

                  <div className="space-y-4 rounded-2xl border border-slate-700/80 bg-slate-900/60 p-4 sm:p-5">
                    <AvatarSelector
                      value={avatarChoice}
                      onChange={(choice) => {
                        setAvatarChoice(choice);
                        setCustomAvatarUrl("");
                        clearFieldError("avatar");
                      }}
                      initials={computedInitials}
                      googlePhotoUrl={googlePhotoUrl}
                      legend="Elige tu avatar"
                      className="mb-0"
                    />

                    <TextField
                      id="profile-avatar-url"
                      name="avatarUrl"
                      label="O usa una URL de imagen para tu avatar (opcional)"
                      type="url"
                      icon="link"
                      maxLength={500}
                      disabled={saving}
                      value={customAvatarUrl}
                      onChange={(e) => {
                        const nextUrl = e.target.value;
                        setCustomAvatarUrl(nextUrl);
                        if (nextUrl.trim()) {
                          setAvatarChoice(CUSTOM_URL_AVATAR_ID);
                        } else {
                          setAvatarChoice(
                            googlePhotoUrl ? GOOGLE_PHOTO_AVATAR_ID : "INI"
                          );
                        }
                        clearFieldError("avatar");
                      }}
                      placeholder="https://ejemplo.com/mi-avatar.png"
                      helpText="Si ingresas una URL válida (https://), reemplazará el avatar predefinido."
                      error={fieldErrors.avatar}
                    />
                  </div>

                  <div className="flex flex-col-reverse gap-3 border-t border-slate-700/80 pt-5 sm:flex-row sm:items-center sm:justify-end">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving}
                      onClick={handleCancelEdit}
                      className="w-full sm:w-auto sm:min-w-[140px]"
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      loading={saving}
                      loadingText="Guardando cambios..."
                      className="w-full sm:w-auto sm:min-w-[180px]"
                    >
                      <Icon name="check" size={17} />
                      Guardar cambios
                    </Button>
                  </div>
                </form>
              </section>
            )}

            <section
              aria-labelledby="danger-zone-heading"
              className="rounded-3xl border border-red-300/90 bg-red-50/75 p-6 shadow-xl shadow-red-950/5 sm:p-8"
            >
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#B91C1C]">
                    <Icon name="alertCircle" size={18} />
                    <span className="text-xs font-bold uppercase tracking-[0.16em]">
                      Acción irreversible
                    </span>
                  </div>
                  <h2
                    id="danger-zone-heading"
                    className="text-lg font-extrabold text-slate-100 sm:text-xl"
                  >
                    Zona de peligro
                  </h2>
                  <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                    Si eliminas tu cuenta, esta acción no se puede deshacer. Se
                    borrará tu perfil y tu acceso a StudyRoom, se eliminarán las
                    salas de estudio que creaste, tus mensajes en otras salas
                    serán anonimizados y tu nombre de usuario{" "}
                    {savedProfile.username ? (
                      <strong className="font-bold text-slate-100">
                        @{savedProfile.username}
                      </strong>
                    ) : (
                      "actual"
                    )}{" "}
                    quedará disponible nuevamente.
                  </p>
                </div>

                <button
                  ref={deleteAccountBtnRef}
                  type="button"
                  disabled={saving || deletingAccount}
                  onClick={handleOpenDeleteModal}
                  className="app-focus btn-danger-solid inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2.5 rounded-xl border border-[#DC2626] bg-[#DC2626] px-5 text-sm font-bold text-[#FFFFFF] shadow-lg shadow-red-950/20 transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C] active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  <Icon name="trash" size={17} />
                  Eliminar cuenta
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      <ConfirmModal
        open={deleteModalOpen}
        title="¿Eliminar tu cuenta definitivamente?"
        description={
          <div className="space-y-3">
            <p>
              Esta acción es <strong>permanente e irreversible</strong>. Al
              confirmar, ocurrirá lo siguiente de inmediato:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
              <li>
                Se eliminará tu perfil y tu cuenta de autenticación en StudyRoom.
              </li>
              <li>
                Se borrarán definitivamente las salas de estudio que hayas
                creado y su contenido asociado.
              </li>
              <li>
                Se liberará tu nombre de usuario{" "}
                {savedProfile.username ? (
                  <strong className="text-slate-100">
                    @{savedProfile.username}
                  </strong>
                ) : null}{" "}
                y tus mensajes en otras salas se anonimizarán sin dejar datos
                huérfanos.
              </li>
            </ul>
          </div>
        }
        cancelLabel="Cancelar"
        confirmLabel="Sí, eliminar mi cuenta"
        loading={deletingAccount}
        loadingText="Eliminando cuenta..."
        destructive
        error={deleteError}
        errorAction={
          requiresRecentLogin ? (
            <Button
              type="button"
              variant="danger"
              disabled={deletingAccount}
              onClick={() => {
                setDeleteModalOpen(false);
                onLogout();
              }}
              className="min-h-10 px-3.5 text-xs"
            >
              <Icon name="logout" size={15} />
              Cerrar sesión y volver a ingresar
            </Button>
          ) : undefined
        }
        returnFocusToRef={deleteAccountBtnRef}
        onCancel={handleCloseDeleteModal}
        onConfirm={() => void handleConfirmDeleteAccount()}
      />

      <Toast
        message={toastMessage}
        variant="success"
        onDismiss={() => setToastMessage("")}
      />

      <footer className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-400">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA
      </footer>
    </div>
  );
}
