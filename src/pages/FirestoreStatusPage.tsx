import { useCallback, useEffect, useState } from "react";
import { fetchFirestoreStatus } from "../services/api";
import { UserProfile } from "../types/auth";
import { FirestoreStatusData } from "../types/status";
import { PostLoginHeader } from "../components/layout/PostLoginHeader";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { Spinner } from "../components/ui/Spinner";

type FetchStatus = "loading" | "success" | "empty" | "error";

function sanitizeFirestoreStatusMessage(rawMessage?: string): string {
  if (!rawMessage || /sprint\s*\d+|end-to-end/i.test(rawMessage)) {
    return "Conexión activa: los datos se consultan en tiempo real desde Cloud Firestore.";
  }
  return rawMessage;
}

export function FirestoreStatusPage({
  user,
  navigateTo,
  onLogout,
}: {
  user: UserProfile;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const [firestoreStatus, setFirestoreStatus] =
    useState<FetchStatus>("loading");
  const [firestoreData, setFirestoreData] =
    useState<FirestoreStatusData | null>(null);
  const [firestoreError, setFirestoreError] = useState<string>("");

  const loadFirestoreData = useCallback(async () => {
    setFirestoreStatus("loading");
    setFirestoreError("");
    try {
      const response = await fetchFirestoreStatus();
      if (response.data) {
        setFirestoreData({
          ...response.data,
          message: sanitizeFirestoreStatusMessage(response.data.message),
        });
        setFirestoreStatus("success");
      } else {
        setFirestoreData(null);
        setFirestoreStatus("empty");
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo consultar el estado de conexión. Inténtalo de nuevo.";
      setFirestoreError(msg);
      setFirestoreStatus("error");
    }
  }, []);

  useEffect(() => {
    loadFirestoreData();
  }, [loadFirestoreData]);

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-slate-950 text-slate-100">
      <PostLoginHeader
        currentPath="/firestore"
        user={user}
        navigateTo={navigateTo}
        onLogout={onLogout}
      />

      <div className="pointer-events-none absolute left-[-8rem] top-[20%] size-80 rounded-full bg-indigo-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-[-9rem] right-[-5rem] size-96 rounded-full bg-[#ffd9c7]/45 blur-3xl" />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-10 focus:outline-none"
      >
        <section
          aria-labelledby="titulo-firestore"
          className="w-full space-y-6 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8"
        >
          <div className="space-y-1.5 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-400">
              Cloud Firestore
            </p>
            <h1
              id="titulo-firestore"
              className="text-2xl font-extrabold text-white"
            >
              Estado de Conexión
            </h1>
            <p className="text-xs text-slate-400 sm:text-sm">
              Dato consultado en tiempo real desde el servidor
            </p>
          </div>

          {firestoreStatus === "loading" && (
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="flex items-center justify-center gap-3 rounded-2xl border border-slate-600 bg-white p-6"
            >
              <Spinner size="md" tone="brand" />
              <span className="text-sm font-bold text-slate-100">
                Cargando dato de Firestore...
              </span>
            </div>
          )}

          {firestoreStatus === "empty" && (
            <div
              role="status"
              aria-live="polite"
              className="space-y-2 rounded-2xl border border-dashed border-slate-600 bg-white p-6 text-center"
            >
              <p className="text-sm font-bold text-slate-100">
                Aún no hay registros de estado disponibles
              </p>
              <p className="text-xs text-slate-400">
                Pulsa el botón para consultar nuevamente la conexión con
                Firestore.
              </p>
            </div>
          )}

          {firestoreStatus === "error" && (
            <div className="space-y-4">
              <Alert variant="error">{firestoreError}</Alert>
              <Button variant="primary" fullWidth onClick={loadFirestoreData}>
                <Icon name="refresh" size={17} />
                Reintentar
              </Button>
            </div>
          )}

          {firestoreStatus === "success" && firestoreData && (
            <div
              role="region"
              aria-label="Dato de Firestore"
              aria-live="polite"
              className="space-y-3 rounded-2xl border border-slate-600 bg-white p-6 text-center shadow-sm"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                <Icon name="checkCircle" size={14} />
                Conectado a Firestore
              </span>
              <p className="text-base font-bold text-slate-100 sm:text-lg">
                {firestoreData.message}
              </p>
              <p className="text-xs text-slate-400">
                Salas activas: <strong>{firestoreData.activeRoomsCount}</strong>
              </p>
            </div>
          )}

          {firestoreStatus !== "error" && (
            <Button
              variant="primary"
              fullWidth
              loading={firestoreStatus === "loading"}
              loadingText="Actualizando dato..."
              onClick={loadFirestoreData}
            >
              <Icon name="refresh" size={17} />
              Actualizar dato
            </Button>
          )}
        </section>
      </main>

      <footer className="relative z-10 border-t border-slate-800/80 py-5 text-center text-xs text-slate-400">
        StudyRoom — Salón de Estudio Colaborativo en Tiempo Real
      </footer>
    </div>
  );
}
