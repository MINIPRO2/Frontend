import { FormEvent, useEffect, useState } from "react";
import {
  ApiFieldError,
  checkUsernameAvailabilityApi,
  fetchCurrentUserProfileApi,
  loginViaBackendAuthApi,
  registerManualProfileApi,
  registerViaBackendAuthApi,
  syncGoogleProfileApi,
} from "../services/api";
import {
  createUserWithEmailAndPassword,
  getFirebaseClientAuth,
  googleProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "../services/firebase";
import { UserProfile } from "../types/auth";
import { mapAuthError } from "../utils/authErrors";
import { consumeRedirectAfterLogin } from "../utils/redirect";
import {
  evaluatePasswordRules,
  PASSWORD_HELP_TEXT,
  USERNAME_HELP_TEXT,
  validateEmail,
  validateFirstName,
  validateLastName,
  validatePassword,
  validateUsername,
} from "../utils/validation";
import { AuthLayout } from "../components/layout/AuthLayout";
import { Alert } from "../components/ui/Alert";
import {
  AvatarSelector,
  resolveAvatarValue,
} from "../components/ui/AvatarSelector";
import { Button } from "../components/ui/Button";
import { GoogleMark, Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";
import { TextField } from "../components/ui/TextField";

type FieldErrors = {
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  password?: string;
  general?: string;
};

export function AuthPage({
  initialMode,
  externalNotice = "",
  externalNoticeVariant = "success",
  onDismissExternalNotice,
  navigateTo,
  onAuthenticated,
}: {
  initialMode: "login" | "register";
  externalNotice?: string;
  externalNoticeVariant?: "success" | "info" | "error";
  onDismissExternalNotice?: () => void;
  navigateTo: (path: string) => void;
  onAuthenticated: (
    profile: UserProfile,
    token: string,
    flashMessage?: string
  ) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [avatarChoice, setAvatarChoice] = useState("INI");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailableMsg, setUsernameAvailableMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [invalidCredentials, setInvalidCredentials] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const computedInitials =
    `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase() ||
    "SM";
  const resolvedAvatar = resolveAvatarValue(avatarChoice, computedInitials);
  const passwordRules = evaluatePasswordRules(password);

  const clearFieldError = (field: keyof FieldErrors) => {
    setInvalidCredentials(false);
    setFieldErrors((prev) => {
      if (!prev[field] && !prev.general) return prev;
      return { ...prev, [field]: undefined, general: undefined };
    });
  };

  const handleUsernameBlur = async () => {
    if (mode !== "register") return;
    const trimmed = username.trim();
    if (!trimmed) return;

    const formatErr = validateUsername(trimmed);
    if (formatErr) {
      setFieldErrors((prev) => ({ ...prev, username: formatErr }));
      setUsernameAvailableMsg("");
      return;
    }

    setCheckingUsername(true);
    setUsernameAvailableMsg("");
    try {
      const res = await checkUsernameAvailabilityApi(trimmed);
      if (!res.available) {
        setFieldErrors((prev) => ({
          ...prev,
          username:
            res.message ||
            "Este nombre de usuario ya está ocupado. Elige otro diferente.",
        }));
      } else {
        setFieldErrors((prev) => ({ ...prev, username: undefined }));
        setUsernameAvailableMsg("Nombre de usuario disponible.");
      }
    } catch (err) {
      if (err instanceof ApiFieldError) {
        setFieldErrors((prev) => ({ ...prev, username: err.message }));
      }
    } finally {
      setCheckingUsername(false);
    }
  };

  const handleEmailBlur = () => {
    if (!email.trim()) return;
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: emailErr }));
    }
  };

  const handlePasswordBlur = () => {
    if (mode !== "register" || !password) return;
    const passErr = validatePassword(password, "register");
    if (passErr) {
      setFieldErrors((prev) => ({ ...prev, password: passErr }));
    }
  };

  const validateClientFields = (): boolean => {
    const errors: FieldErrors = {};

    if (mode === "register") {
      const firstErr = validateFirstName(firstName);
      if (firstErr) errors.firstName = firstErr;

      const lastErr = validateLastName(lastName);
      if (lastErr) errors.lastName = lastErr;

      const userErr = validateUsername(username);
      if (userErr) errors.username = userErr;
    }

    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;

    const passErr = validatePassword(password, mode);
    if (passErr) errors.password = passErr;

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    setNotice("");
    onDismissExternalNotice?.();
    setInvalidCredentials(false);

    if (!validateClientFields()) {
      return;
    }

    setLoading(true);
    setFieldErrors({});

    try {
      const fbAuth = getFirebaseClientAuth();

      if (mode === "register") {
        const check = await checkUsernameAvailabilityApi(username.trim());
        if (!check.available) {
          setFieldErrors({
            username:
              check.message ||
              "Este nombre de usuario ya está ocupado. Elige otro diferente.",
          });
          setLoading(false);
          return;
        }

        if (fbAuth) {
          try {
            const cred = await createUserWithEmailAndPassword(
              fbAuth,
              email.trim(),
              password
            );
            try {
              const idToken = await cred.user.getIdToken();
              const apiRes = await registerManualProfileApi(idToken, {
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                username: username.trim(),
                email: email.trim().toLowerCase(),
                avatar: resolvedAvatar,
              });
              if (apiRes.data) {
                const postAuthTarget =
                  consumeRedirectAfterLogin() || "/dashboard";
                onAuthenticated(
                  apiRes.data,
                  idToken,
                  "¡Cuenta creada con éxito! Bienvenido a StudyRoom."
                );
                navigateTo(postAuthTarget);
                return;
              }
            } catch (profileErr) {
              // Evita dejar un usuario huérfano si falló el guardado del perfil
              await cred.user.delete().catch(() => {});
              throw profileErr;
            }
          } catch (fbErr: unknown) {
            const code = (fbErr as { code?: string })?.code || "";
            if (
              code !== "auth/configuration-not-found" &&
              code !== "auth/operation-not-allowed"
            ) {
              throw fbErr;
            }
          }
        }

        const apiRes = await registerViaBackendAuthApi({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          username: username.trim(),
          email: email.trim().toLowerCase(),
          password,
          avatar: resolvedAvatar,
        });
        if (apiRes.data && apiRes.token) {
          const postAuthTarget = consumeRedirectAfterLogin() || "/dashboard";
          onAuthenticated(
            apiRes.data,
            apiRes.token,
            "¡Cuenta creada con éxito! Bienvenido a StudyRoom."
          );
          navigateTo(postAuthTarget);
          return;
        }
      } else {
        let fbAuthError: unknown = null;
        if (fbAuth) {
          try {
            const cred = await signInWithEmailAndPassword(
              fbAuth,
              email.trim(),
              password
            );
            const idToken = await cred.user.getIdToken();
            try {
              const meRes = await fetchCurrentUserProfileApi(idToken);
              if (meRes.data) {
                const needsUsername =
                  meRes.requiresUsername || !meRes.data.username;
                const postAuthTarget = needsUsername
                  ? "/completar-username"
                  : consumeRedirectAfterLogin() || "/dashboard";
                onAuthenticated(
                  meRes.data,
                  idToken,
                  needsUsername ? undefined : "Has iniciado sesión correctamente."
                );
                navigateTo(postAuthTarget);
                return;
              }
            } catch (profileErr) {
              if (profileErr instanceof ApiFieldError && profileErr.status === 404) {
                const recovered = await syncGoogleProfileApi(idToken, {
                  email: cred.user.email || email.trim().toLowerCase(),
                  firstName:
                    cred.user.displayName?.split(" ")[0] || "Estudiante",
                  lastName:
                    cred.user.displayName?.split(" ").slice(1).join(" ") || "",
                });
                if (recovered.data) {
                  const needsUsername =
                    recovered.requiresUsername || !recovered.data.username;
                  const postAuthTarget = needsUsername
                    ? "/completar-username"
                    : consumeRedirectAfterLogin() || "/dashboard";
                  onAuthenticated(
                    recovered.data,
                    idToken,
                    needsUsername
                      ? undefined
                      : "Has iniciado sesión correctamente."
                  );
                  navigateTo(postAuthTarget);
                  return;
                }
              }
              throw profileErr;
            }
          } catch (fbErr: unknown) {
            if (fbErr instanceof ApiFieldError) {
              throw fbErr;
            }
            const code = (fbErr as { code?: string })?.code || "";
            const canTryBackendFallback =
              code === "auth/configuration-not-found" ||
              code === "auth/operation-not-allowed" ||
              code === "auth/invalid-credential" ||
              code === "auth/wrong-password" ||
              code === "auth/user-not-found";
            if (!canTryBackendFallback) {
              throw fbErr;
            }
            fbAuthError = fbErr;
          }
        }

        try {
          const apiRes = await loginViaBackendAuthApi({
            email: email.trim().toLowerCase(),
            password,
          });
          if (apiRes.data && apiRes.token) {
            const needsUsername =
              apiRes.requiresUsername || !apiRes.data.username;
            const postAuthTarget = needsUsername
              ? "/completar-username"
              : consumeRedirectAfterLogin() || "/dashboard";
            onAuthenticated(
              apiRes.data,
              apiRes.token,
              needsUsername ? undefined : "Has iniciado sesión correctamente."
            );
            navigateTo(postAuthTarget);
            return;
          }
        } catch (backendErr) {
          throw fbAuthError && !(backendErr instanceof ApiFieldError)
            ? fbAuthError
            : backendErr;
        }
      }
    } catch (err: unknown) {
      const mapped = mapAuthError(err, mode);
      if (mapped.field) {
        setFieldErrors({ [mapped.field]: mapped.message });
      } else {
        setInvalidCredentials(Boolean(mapped.isInvalidCredentials));
        setFieldErrors({ general: mapped.message });
      }
    } finally {
      setLoading(false);
    }
  };

  const continueWithGoogle = async () => {
    const fbAuth = getFirebaseClientAuth();

    if (!fbAuth) {
      setFieldErrors({
        general:
          "El acceso con Google no está disponible en este momento. Puedes ingresar con tu correo.",
      });
      return;
    }

    const popupPromise = signInWithPopup(fbAuth, googleProvider);
    setFieldErrors({});
    setInvalidCredentials(false);
    onDismissExternalNotice?.();
    setNotice("Conectando con tu cuenta de Google...");
    setLoading(true);

    try {
      const cred = await popupPromise;
      const idToken = await cred.user.getIdToken();
      const syncRes = await syncGoogleProfileApi(idToken, {
        email: cred.user.email || "",
        firstName: cred.user.displayName?.split(" ")[0] || "Estudiante",
        lastName: cred.user.displayName?.split(" ").slice(1).join(" ") || "",
        avatar: cred.user.photoURL || undefined,
      });
      if (syncRes.data) {
        const needsUsername =
          syncRes.requiresUsername || !syncRes.data.username;
        const postAuthTarget = needsUsername
          ? "/completar-username"
          : consumeRedirectAfterLogin() || "/dashboard";
        onAuthenticated(
          syncRes.data,
          idToken,
          needsUsername
            ? undefined
            : "Has iniciado sesión con Google correctamente."
        );
        navigateTo(postAuthTarget);
      }
    } catch (err: unknown) {
      setNotice("");
      const mapped = mapAuthError(err, "google");
      setFieldErrors({ general: mapped.message });
    } finally {
      setLoading(false);
    }
  };

  const recoverPassword = async () => {
    setFieldErrors({});
    setInvalidCredentials(false);
    const emailErr = validateEmail(
      email,
      "Escribe primero tu correo para recuperar la contraseña."
    );
    if (emailErr) {
      setFieldErrors({ email: emailErr });
      return;
    }

    const cleanEmail = email.trim();
    const fbAuth = getFirebaseClientAuth();
    if (fbAuth) {
      try {
        await sendPasswordResetEmail(fbAuth, cleanEmail);
      } catch {
        // Aviso estándar por privacidad
      }
    }
    setNotice(`Enviaremos las instrucciones de recuperación a ${cleanEmail}.`);
  };

  const switchMode = () => {
    const nextMode = mode === "login" ? "register" : "login";
    setMode(nextMode);
    setFieldErrors({});
    setInvalidCredentials(false);
    setNotice("");
    onDismissExternalNotice?.();
    setUsernameAvailableMsg("");
    navigateTo(nextMode === "register" ? "/register" : "/login");
  };

  return (
    <AuthLayout
      onBrandClick={() => {
        setMode("login");
        setFieldErrors({});
        setInvalidCredentials(false);
        setNotice("");
        navigateTo("/login");
      }}
    >
      <div className="mb-7 text-center">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-indigo-400">
          {mode === "login" ? "Bienvenido de nuevo" : "Únete a StudyRoom"}
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {mode === "login" ? "Iniciar sesión" : "Crear una cuenta"}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {mode === "login"
            ? "Ingresa con tu correo o Google"
            : "Regístrate con tu correo o Google"}
        </p>
      </div>

      {externalNotice && (
        <Alert
          variant={externalNoticeVariant}
          onDismiss={onDismissExternalNotice}
          className="mb-5"
        >
          {externalNotice}
        </Alert>
      )}

      <Button
        variant="secondary"
        fullWidth
        disabled={loading}
        onClick={continueWithGoogle}
      >
        <GoogleMark />
        Continuar con Google
      </Button>

      <div className="my-6 flex items-center gap-3" aria-hidden="true">
        <div className="h-px flex-1 bg-slate-600" />
        <span className="text-xs font-medium text-slate-400">
          {mode === "login"
            ? "o ingresa con tu correo"
            : "o regístrate con tu correo"}
        </span>
        <div className="h-px flex-1 bg-slate-600" />
      </div>

      <form onSubmit={submitAuth} noValidate>
        {mode === "register" && (
          <>
            <div className="mb-4 grid gap-4 sm:grid-cols-2">
              <TextField
                id="register-firstName"
                label="Nombres"
                type="text"
                autoComplete="given-name"
                required
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  clearFieldError("firstName");
                }}
                placeholder="Ej. Santiago"
                error={fieldErrors.firstName}
              />

              <TextField
                id="register-lastName"
                label="Apellidos"
                type="text"
                autoComplete="family-name"
                required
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
              id="register-username"
              label="Nombre de usuario"
              type="text"
              icon="user"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameAvailableMsg("");
                clearFieldError("username");
              }}
              onBlur={handleUsernameBlur}
              placeholder="Ej. santi.martinez"
              helpText={USERNAME_HELP_TEXT}
              error={fieldErrors.username}
              containerClassName="mb-4"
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
                  {usernameAvailableMsg && !fieldErrors.username && (
                    <p
                      role="status"
                      className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-300"
                    >
                      <Icon name="checkCircle" size={15} />
                      {usernameAvailableMsg}
                    </p>
                  )}
                </>
              }
            />

            <AvatarSelector
              value={avatarChoice}
              onChange={setAvatarChoice}
              initials={computedInitials}
              legend="Elige tu avatar"
              className="mb-5"
            />
          </>
        )}

        <TextField
          id="login-email"
          label="Correo"
          type="email"
          icon="mail"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearFieldError("email");
          }}
          onBlur={handleEmailBlur}
          placeholder="ejemplo@correo.com"
          error={fieldErrors.email}
          isInvalid={invalidCredentials}
          containerClassName="mb-4"
        />

        <TextField
          id="login-password"
          label="Contraseña"
          type={showPassword ? "text" : "password"}
          icon="lock"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearFieldError("password");
          }}
          onBlur={handlePasswordBlur}
          placeholder={
            mode === "login"
              ? "Ingresa tu contraseña"
              : "Crea una contraseña segura"
          }
          helpText={mode === "register" ? PASSWORD_HELP_TEXT : undefined}
          error={fieldErrors.password}
          isInvalid={invalidCredentials}
          labelAction={
            mode === "login" ? (
              <Button variant="link" onClick={recoverPassword}>
                ¿Olvidaste tu contraseña?
              </Button>
            ) : undefined
          }
          trailingElement={
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="app-focus absolute inset-y-1 right-1 grid w-10 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
              aria-label={
                showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
              }
              aria-pressed={showPassword}
            >
              <Icon name={showPassword ? "eyeOff" : "eye"} size={20} />
            </button>
          }
          statusMessage={
            mode === "register" && password.length > 0 ? (
              <ul
                aria-label="Requisitos de la contraseña"
                className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold"
              >
                <li
                  className={`flex items-center gap-1 ${
                    passwordRules.hasMinLength
                      ? "text-emerald-300"
                      : "text-slate-400"
                  }`}
                >
                  <Icon
                    name={passwordRules.hasMinLength ? "checkCircle" : "info"}
                    size={13}
                  />
                  Al menos 8 caracteres
                </li>
                <li
                  className={`flex items-center gap-1 ${
                    passwordRules.hasLetterAndNumber
                      ? "text-emerald-300"
                      : "text-slate-400"
                  }`}
                >
                  <Icon
                    name={
                      passwordRules.hasLetterAndNumber ? "checkCircle" : "info"
                    }
                    size={13}
                  />
                  Letras y números
                </li>
              </ul>
            ) : undefined
          }
        />

        <div className="min-h-6 pt-3">
          {fieldErrors.general && (
            <Alert id="auth-error" variant="error">
              {fieldErrors.general}
            </Alert>
          )}
          {notice && !fieldErrors.general && (
            <Alert variant="success" onDismiss={() => setNotice("")}>
              {notice}
            </Alert>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          fullWidth
          loading={loading}
          loadingText={
            mode === "login" ? "Iniciando sesión..." : "Creando tu cuenta..."
          }
          className="mt-3"
        >
          {mode === "login" ? "Iniciar sesión" : "Crear cuenta"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        {mode === "login" ? "¿No tienes cuenta?" : "¿Ya tienes una cuenta?"}{" "}
        <Button variant="link" onClick={switchMode} className="text-sm">
          {mode === "login" ? "Regístrate aquí" : "Inicia sesión"}
        </Button>
      </p>
    </AuthLayout>
  );
}
