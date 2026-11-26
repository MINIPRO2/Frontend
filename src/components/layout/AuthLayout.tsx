import React from "react";
import { Icon } from "../ui/Icon";

export function AuthLayout({
  children,
  onBrandClick,
  footerText = "Al continuar, aceptas los términos de uso y la política de privacidad de StudyRoom.",
}: {
  children: React.ReactNode;
  onBrandClick?: () => void;
  footerText?: string;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 px-4 py-8 text-slate-100 selection:bg-indigo-500/40 sm:px-6 sm:py-10">
      <div className="pointer-events-none absolute left-[-8rem] top-[20%] size-80 rounded-full bg-indigo-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-[-9rem] right-[-5rem] size-96 rounded-full bg-[#ffd9c7]/45 blur-3xl" />

      <main
        id="contenido-principal"
        tabIndex={-1}
        className="relative mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-lg flex-col justify-center focus:outline-none"
      >
        <header className="mb-7 text-center">
          {onBrandClick ? (
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                onBrandClick();
              }}
              className="app-focus mx-auto inline-flex items-center gap-3 rounded-xl"
              aria-label="StudyRoom, volver al inicio"
            >
              <span className="grid size-11 place-items-center rounded-2xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/25">
                <Icon name="book" size={24} />
              </span>
              <span className="text-2xl font-extrabold tracking-tight text-white">
                StudyRoom
              </span>
            </a>
          ) : (
            <div className="mx-auto inline-flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/25">
                <Icon name="book" size={24} />
              </span>
              <span className="text-2xl font-extrabold tracking-tight text-white">
                StudyRoom
              </span>
            </div>
          )}
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
            Tu salón de estudio colaborativo en tiempo real
          </p>
        </header>

        <section className="rounded-3xl border border-slate-700/80 bg-slate-800/90 p-6 shadow-2xl shadow-black/10 sm:p-8">
          {children}
        </section>

        <footer className="mt-6 text-center text-xs leading-relaxed text-slate-400">
          {footerText}
        </footer>
      </main>
    </div>
  );
}
