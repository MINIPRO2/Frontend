import { useEffect, useRef, useState } from "react";
import { UserProfile } from "../../types/auth";
import { isFirestoreAdmin } from "../../utils/owner";
import { AvatarBadgeContent } from "../ui/AvatarBadge";
import { Icon } from "../ui/Icon";

export function PostLoginHeader({
  currentPath,
  user,
  navigateTo,
  onLogout,
}: {
  currentPath: "/dashboard" | "/perfil" | "/firestore" | "/salas";
  user: UserProfile;
  navigateTo: (path: string) => void;
  onLogout: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const canSeeFirestore = isFirestoreAdmin(user);

  useEffect(() => {
    const closeMenu = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen((wasOpen) => {
          if (wasOpen) {
            window.requestAnimationFrame(() => {
              menuTriggerRef.current?.focus();
            });
          }
          return false;
        });
      }
    };
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const fullName = `${user.firstName} ${user.lastName}`.trim() || "Estudiante";
  const fallbackInitials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() ||
    "SM";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <a
          href="/dashboard"
          onClick={(e) => {
            e.preventDefault();
            navigateTo("/dashboard");
          }}
          className="app-focus flex shrink-0 items-center gap-2.5 rounded-lg sm:gap-3"
          aria-label="StudyRoom, ir al panel principal"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/25">
            <Icon name="book" size={20} />
          </span>
          <span className="hidden text-lg font-extrabold tracking-tight text-white min-[420px]:inline">
            StudyRoom
          </span>
        </a>

        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <nav
            aria-label="Navegación privada"
            className="flex items-center gap-1 sm:gap-1.5"
          >
            <a
              href="/dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("/dashboard");
              }}
              aria-current={currentPath === "/dashboard" ? "page" : undefined}
              className={`app-focus whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-3 ${
                currentPath === "/dashboard"
                  ? "bg-indigo-500 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              Panel
            </a>
            <a
              href="/perfil"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("/perfil");
              }}
              aria-current={currentPath === "/perfil" ? "page" : undefined}
              className={`app-focus whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-3 ${
                currentPath === "/perfil"
                  ? "bg-indigo-500 text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              Mi Perfil
            </a>
            {canSeeFirestore && (
              <a
                href="/firestore"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/firestore");
                }}
                aria-current={currentPath === "/firestore" ? "page" : undefined}
                className={`app-focus whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-3 ${
                  currentPath === "/firestore"
                    ? "bg-indigo-500 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <span className="hidden sm:inline">Estado </span>Firestore
              </a>
            )}
          </nav>

          <p className="hidden text-sm text-slate-400 md:block">
            ¡Hola,{" "}
            <strong className="font-semibold text-slate-200">
              {user.firstName}
            </strong>
            !
          </p>

          <div className="relative shrink-0" ref={menuRef}>
            <button
              ref={menuTriggerRef}
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="app-focus flex items-center gap-1.5 rounded-xl p-1 transition hover:bg-slate-800 sm:gap-2"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Menú de cuenta de ${fullName}`}
            >
              <span className="grid size-10 overflow-hidden place-items-center rounded-xl bg-gradient-to-br from-indigo-400 to-violet-600 text-sm font-bold text-white shadow-lg shadow-indigo-950">
                <AvatarBadgeContent
                  avatar={user.avatar}
                  fallback={fallbackInitials}
                />
              </span>
              <Icon name="chevron" size={15} />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-14 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700 bg-slate-800 p-1.5 shadow-2xl shadow-black/40"
              >
                <div className="border-b border-slate-700 px-3 py-2.5">
                  <p className="truncate text-sm font-semibold text-white">
                    {fullName}
                  </p>
                  {user.username && (
                    <p className="truncate text-xs font-bold text-indigo-300">
                      @{user.username}
                    </p>
                  )}
                  <p className="truncate text-xs text-slate-400">{user.email}</p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigateTo("/perfil");
                  }}
                  className="app-focus mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-bold text-slate-100 transition hover:bg-slate-700"
                >
                  <Icon name="user" size={17} /> Mi Perfil
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                  className="app-focus mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-bold text-red-700 transition hover:bg-red-50 hover:text-red-800"
                >
                  <Icon name="logout" size={17} /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
