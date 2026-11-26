import { Button } from "../components/ui/Button";

export function NotFoundPage({
  isAuthenticated,
  onBack,
}: {
  isAuthenticated: boolean;
  onBack: () => void;
}) {
  return (
    <div className="relative flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <main
        id="contenido-principal"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-10 focus:outline-none"
      >
        <section
          aria-labelledby="titulo-404"
          className="w-full space-y-4 rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 text-center shadow-xl sm:p-8"
        >
          <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-400">
            Error 404
          </p>
          <h1 id="titulo-404" className="text-2xl font-extrabold text-white">
            Página no encontrada
          </h1>
          <p className="text-sm text-slate-400">
            La dirección que ingresaste no existe en StudyRoom.
          </p>
          <div className="pt-2">
            <Button variant="primary" onClick={onBack}>
              {isAuthenticated ? "Volver al panel" : "Ir al inicio de sesión"}
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
