import { UserProfile } from "../types/auth";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { Alert } from "../components/ui/Alert";
import { AvatarBadgeContent } from "../components/ui/AvatarBadge";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";

export type SessionSyncStatus = "idle" | "loading" | "success" | "error";

export function DashboardPage({
  user,
  sessionStatus,
  sessionError,
  flashMessage,
  onDismissFlash,
  onRetrySession,
  navigateTo,
  onLogout,
}: {
  user: UserProfile;
  sessionStatus: SessionSyncStatus;
  sessionError: string;
  flashMessage: string;
  onDismissFlash: () => void;
  onRetrySession: () => void;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const fullName = `${user.firstName} ${user.lastName}`.trim() || "Estudiante";
  const fallbackInitials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() ||
    "SM";

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-indigo-500/40">
      <PostLoginHeader
        currentPath="/dashboard"
        user={user}
        navigateTo={navigateTo}
        onLogout={onLogout}
      />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-8 focus:outline-none sm:px-6 lg:px-8 lg:pt-12"
      >
        {flashMessage && (
          <Alert
            variant="success"
            onDismiss={onDismissFlash}
            className="mb-6"
          >
            {flashMessage}
          </Alert>
        )}

        {sessionStatus === "loading" && (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="mb-6 flex items-center gap-3 rounded-2xl border border-slate-700 bg-white px-4 py-3 text-sm font-semibold text-slate-200 shadow-sm"
          >
            <Spinner tone="brand" />
            <span>Actualizando información de tu perfil...</span>
          </div>
        )}

        {sessionStatus === "error" && sessionError && (
          <Alert variant="error" className="mb-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{sessionError}</span>
              <Button
                variant="secondary"
                onClick={onRetrySession}
                className="min-h-10 shrink-0 px-3.5 text-xs"
              >
                <Icon name="refresh" size={15} />
                Reintentar
              </Button>
            </div>
          </Alert>
        )}

        <section
          aria-labelledby="welcome-heading"
          className="mb-8 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
        >
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span
                className="grid size-14 shrink-0 overflow-hidden place-items-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-600 text-lg font-extrabold text-white shadow-lg shadow-indigo-500/25"
                aria-hidden="true"
              >
                <AvatarBadgeContent
                  avatar={user.avatar}
                  fallback={fallbackInitials}
                />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-400">
                    Panel principal
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    <Icon name="checkCircle" size={12} />
                    Sesión activa
                  </span>
                </div>
                <h1
                  id="welcome-heading"
                  className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                >
                  ¡Bienvenido, {fullName}!
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-400">
                  {user.username && (
                    <span className="font-bold text-indigo-300">
                      @{user.username}
                    </span>
                  )}
                  <span aria-hidden="true">•</span>
                  <span className="break-all">{user.email}</span>
                </div>
              </div>
            </div>

            <Button
              variant="dangerOutline"
              onClick={onLogout}
              className="w-full shrink-0 sm:w-auto"
            >
              <Icon name="logout" size={17} /> Cerrar sesión
            </Button>
          </div>
        </section>

        <section aria-labelledby="rooms-title">
          <div className="mb-5">
            <div className="flex items-center gap-2 text-indigo-400">
              <Icon name="grid" size={18} />
              <span className="text-xs font-bold uppercase tracking-[.16em]">
                Tu espacio de estudio
              </span>
            </div>
            <h2
              id="rooms-title"
              className="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl"
            >
              Mis salas de estudio
            </h2>
          </div>

          <div className="rounded-3xl border border-dashed border-slate-700 bg-slate-900/45 px-6 py-16 text-center">
            <div className="mx-auto mb-5 grid size-20 place-items-center rounded-full bg-slate-800 text-indigo-300">
              <Icon name="book" size={34} />
            </div>
            <h3 className="text-xl font-bold text-white">
              Aún no tienes salas registradas
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
              Tu cuenta está activa y lista. Aquí aparecerán tus salones de
              estudio colaborativo.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-400">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real · Accesibilidad
        WCAG 2.2 AA
      </footer>
    </div>
  );
}
