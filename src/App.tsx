import React, { useCallback, useEffect, useState } from "react";
import { ApiFieldError, fetchCurrentUserProfileApi } from "./services/api";
import {
  firebaseSignOut,
  getFirebaseClientAuth,
  onAuthStateChanged,
} from "./services/firebase";
import { UserProfile } from "./types/auth";
import { Room } from "./types/room";
import { isFirestoreAdmin } from "./utils/owner";
import { AuthPage } from "./pages/AuthPage";
import { CompleteUsernamePage } from "./pages/CompleteUsernamePage";
import { DashboardPage, SessionSyncStatus } from "./pages/DashboardPage";
import { FirestoreStatusPage } from "./pages/FirestoreStatusPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RoomPage } from "./pages/RoomPage";

const SESSION_STORAGE_TOKEN_KEY = "studyroom_auth_token";
const SESSION_STORAGE_USER_KEY = "studyroom_auth_user";

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "") return "/";
  const clean =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;
  if (clean === "/panel") return "/dashboard";
  if (clean === "/ingreso") return "/login";
  if (clean === "/registro") return "/register";
  if (clean === "/profile" || clean === "/mi-perfil") return "/perfil";
  if (clean.startsWith("/sala/")) {
    return `/salas/${clean.slice("/sala/".length)}`;
  }
  if (clean.startsWith("/rooms/")) {
    return `/salas/${clean.slice("/rooms/".length)}`;
  }
  return clean;
}

function extractRoomIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/salas\/([^/]+)$/);
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || null;
  } catch {
    return match[1].trim() || null;
  }
}

export function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(window.location.pathname)
  );
  const [authToken, setAuthToken] = useState<string | null>(() =>
    localStorage.getItem(SESSION_STORAGE_TOKEN_KEY)
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_USER_KEY);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  });
  const [sessionStatus, setSessionStatus] =
    useState<SessionSyncStatus>("idle");
  const [sessionError, setSessionError] = useState("");
  const [flashMessage, setFlashMessage] = useState("");
  const [authFarewellMessage, setAuthFarewellMessage] = useState("");
  const [activeRoomPreview, setActiveRoomPreview] = useState<Room | null>(null);

  const navigateTo = useCallback(
    (path: string, options?: { replace?: boolean }) => {
      const normalized = normalizePath(path);
      if (options?.replace) {
        window.history.replaceState({}, "", normalized);
      } else {
        window.history.pushState({}, "", normalized);
      }
      setCurrentPath(normalized);
    },
    []
  );

  const handleAuthenticated = useCallback(
    (profile: UserProfile, token: string, nextFlash?: string) => {
      localStorage.setItem(SESSION_STORAGE_TOKEN_KEY, token);
      localStorage.setItem(SESSION_STORAGE_USER_KEY, JSON.stringify(profile));
      setAuthToken(token);
      setCurrentUser(profile);
      setSessionStatus("success");
      setSessionError("");
      setAuthFarewellMessage("");
      if (nextFlash) {
        setFlashMessage(nextFlash);
      }
    },
    []
  );

  const handleProfileUpdated = useCallback(
    (profile: UserProfile, nextFlash?: string, refreshedToken?: string) => {
      localStorage.setItem(SESSION_STORAGE_USER_KEY, JSON.stringify(profile));
      if (refreshedToken) {
        localStorage.setItem(SESSION_STORAGE_TOKEN_KEY, refreshedToken);
        setAuthToken(refreshedToken);
      }
      setCurrentUser(profile);
      setSessionStatus("success");
      setSessionError("");
      setAuthFarewellMessage("");
      if (nextFlash) {
        setFlashMessage(nextFlash);
      }
    },
    []
  );

  const handleLogout = useCallback(async () => {
    const fbAuth = getFirebaseClientAuth();
    if (fbAuth) {
      try {
        await firebaseSignOut(fbAuth);
      } catch {
        // Continúa cerrando sesión local
      }
    }
    localStorage.removeItem(SESSION_STORAGE_TOKEN_KEY);
    localStorage.removeItem(SESSION_STORAGE_USER_KEY);
    setAuthToken(null);
    setCurrentUser(null);
    setSessionStatus("idle");
    setSessionError("");
    setFlashMessage("");
    navigateTo("/login", { replace: true });
  }, [navigateTo]);

  const handleAccountDeleted = useCallback(async () => {
    const fbAuth = getFirebaseClientAuth();
    if (fbAuth) {
      try {
        await firebaseSignOut(fbAuth);
      } catch {
        // Continúa con limpieza total del cliente
      }
    }
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      localStorage.removeItem(SESSION_STORAGE_TOKEN_KEY);
      localStorage.removeItem(SESSION_STORAGE_USER_KEY);
    }
    setAuthToken(null);
    setCurrentUser(null);
    setSessionStatus("idle");
    setSessionError("");
    setFlashMessage("");
    setAuthFarewellMessage(
      "Tu cuenta ha sido eliminada correctamente. ¡Hasta pronto!"
    );
    navigateTo("/login", { replace: true });
  }, [navigateTo]);

  const syncCurrentUserProfile = useCallback(
    async (tokenToVerify: string) => {
      setSessionStatus("loading");
      setSessionError("");
      try {
        const res = await fetchCurrentUserProfileApi(tokenToVerify);
        if (res.data) {
          handleProfileUpdated(res.data);
        } else {
          setSessionStatus("success");
        }
      } catch (err) {
        if (err instanceof ApiFieldError && err.status === 401) {
          await handleLogout();
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : "No pudimos actualizar tu perfil en este momento. Inténtalo de nuevo.";
        setSessionError(msg);
        setSessionStatus("error");
      }
    },
    [handleProfileUpdated, handleLogout]
  );

  useEffect(() => {
    const fbAuth = getFirebaseClientAuth();
    if (!fbAuth) return;
    const unsubscribe = onAuthStateChanged(fbAuth, async (fbUser) => {
      if (!fbUser) return;
      const storedToken = localStorage.getItem(SESSION_STORAGE_TOKEN_KEY);
      if (!storedToken || storedToken.startsWith("sr1.")) return;
      try {
        const freshToken = await fbUser.getIdToken();
        if (freshToken && freshToken !== storedToken) {
          localStorage.setItem(SESSION_STORAGE_TOKEN_KEY, freshToken);
          setAuthToken(freshToken);
        }
      } catch {
        // Mantiene el token actual hasta la próxima verificación
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    setSessionStatus("loading");
    setSessionError("");
    fetchCurrentUserProfileApi(authToken)
      .then((res) => {
        if (!active) return;
        if (res.data) {
          handleProfileUpdated(res.data);
        } else {
          setSessionStatus("success");
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiFieldError && err.status === 401) {
          handleLogout();
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : "No pudimos actualizar tu perfil en este momento. Inténtalo de nuevo.";
        setSessionError(msg);
        setSessionStatus("error");
      });
    return () => {
      active = false;
    };
  }, [authToken, handleProfileUpdated, handleLogout]);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const isAuthenticated = Boolean(currentUser && authToken);
  const needsUsername = Boolean(
    currentUser && (currentUser.requiresUsername || !currentUser.username)
  );
  const canSeeFirestore = isFirestoreAdmin(currentUser);
  const activeRoomId = extractRoomIdFromPath(currentPath);

  useEffect(() => {
    const isPrivateRoute =
      currentPath === "/dashboard" ||
      currentPath === "/perfil" ||
      currentPath === "/firestore" ||
      currentPath === "/completar-username" ||
      Boolean(activeRoomId);

    if (!isAuthenticated) {
      if (isPrivateRoute) {
        navigateTo("/login", { replace: true });
      }
      return;
    }

    if (needsUsername && currentPath !== "/completar-username") {
      navigateTo("/completar-username", { replace: true });
      return;
    }

    if (currentPath === "/firestore" && !canSeeFirestore) {
      navigateTo("/dashboard", { replace: true });
      return;
    }

    if (
      !needsUsername &&
      (currentPath === "/" ||
        currentPath === "/login" ||
        currentPath === "/register" ||
        currentPath === "/completar-username")
    ) {
      navigateTo("/dashboard", { replace: true });
    }
  }, [
    currentPath,
    isAuthenticated,
    needsUsername,
    canSeeFirestore,
    activeRoomId,
    navigateTo,
  ]);

  useEffect(() => {
    if (currentPath === "/" || currentPath === "/login") {
      document.title = "Iniciar sesión | StudyRoom";
    } else if (currentPath === "/register") {
      document.title = "Crear una cuenta | StudyRoom";
    } else if (currentPath === "/completar-username") {
      document.title = "Elegir nombre de usuario | StudyRoom";
    } else if (currentPath === "/dashboard") {
      document.title = "Panel de estudio | StudyRoom";
    } else if (currentPath === "/perfil") {
      document.title = "Mi Perfil | StudyRoom";
    } else if (activeRoomId) {
      document.title = "Sala de estudio | StudyRoom";
    } else if (currentPath === "/firestore") {
      document.title = "Estado Firestore | StudyRoom";
    } else {
      document.title = "Página no encontrada (404) | StudyRoom";
    }
  }, [currentPath, activeRoomId]);

  const handleSkipToContent = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const mainEl = document.getElementById("contenido-principal");
    mainEl?.focus();
  };

  const isKnownRoute =
    currentPath === "/" ||
    currentPath === "/login" ||
    currentPath === "/register" ||
    currentPath === "/completar-username" ||
    currentPath === "/dashboard" ||
    currentPath === "/perfil" ||
    currentPath === "/firestore" ||
    Boolean(activeRoomId);

  return (
    <>
      <a
        href="#contenido-principal"
        onClick={handleSkipToContent}
        className="skip-link"
      >
        Saltar al contenido
      </a>

      {(currentPath === "/" ||
        currentPath === "/login" ||
        currentPath === "/register") &&
        !isAuthenticated && (
          <AuthPage
            initialMode={currentPath === "/register" ? "register" : "login"}
            externalNotice={authFarewellMessage}
            onDismissExternalNotice={() => setAuthFarewellMessage("")}
            navigateTo={navigateTo}
            onAuthenticated={handleAuthenticated}
          />
        )}

      {currentPath === "/completar-username" &&
        currentUser &&
        authToken &&
        needsUsername && (
          <CompleteUsernamePage
            user={currentUser}
            token={authToken}
            onProfileUpdated={handleProfileUpdated}
            onLogout={handleLogout}
            navigateTo={navigateTo}
          />
        )}

      {currentPath === "/dashboard" &&
        currentUser &&
        authToken &&
        !needsUsername && (
          <DashboardPage
            user={currentUser}
            token={authToken}
            sessionStatus={sessionStatus}
            sessionError={sessionError}
            flashMessage={flashMessage}
            onDismissFlash={() => setFlashMessage("")}
            onRetrySession={() => syncCurrentUserProfile(authToken)}
            onSessionExpired={handleLogout}
            onEnterRoom={(room) => {
              setActiveRoomPreview(room);
              navigateTo(`/salas/${encodeURIComponent(room.id)}`);
            }}
            navigateTo={navigateTo}
            onLogout={handleLogout}
          />
        )}

      {activeRoomId &&
        currentUser &&
        authToken &&
        !needsUsername && (
          <RoomPage
            roomId={activeRoomId}
            initialRoom={
              activeRoomPreview && activeRoomPreview.id === activeRoomId
                ? activeRoomPreview
                : null
            }
            user={currentUser}
            token={authToken}
            onSessionExpired={handleLogout}
            navigateTo={navigateTo}
            onLogout={handleLogout}
          />
        )}

      {currentPath === "/perfil" &&
        currentUser &&
        authToken &&
        !needsUsername && (
          <ProfilePage
            user={currentUser}
            token={authToken}
            onProfileUpdated={handleProfileUpdated}
            onAccountDeleted={handleAccountDeleted}
            onSessionExpired={handleLogout}
            navigateTo={navigateTo}
            onLogout={handleLogout}
          />
        )}

      {currentPath === "/firestore" &&
        currentUser &&
        authToken &&
        !needsUsername &&
        canSeeFirestore && (
          <FirestoreStatusPage
            user={currentUser}
            navigateTo={navigateTo}
            onLogout={handleLogout}
          />
        )}

      {!isKnownRoute && (
        <NotFoundPage
          isAuthenticated={isAuthenticated && !needsUsername}
          onBack={() =>
            navigateTo(
              isAuthenticated
                ? needsUsername
                  ? "/completar-username"
                  : "/dashboard"
                : "/login"
            )
          }
        />
      )}
    </>
  );
}

export default App;
