import React, { useEffect, useRef, useState } from "react";
import { UserProfile } from "../../types/auth";
import { isFirestoreAdmin } from "../../utils/owner";
import { AvatarBadgeContent } from "../ui/AvatarBadge";
import { ConfirmModal } from "../ui/ConfirmModal";
import { Icon } from "../ui/Icon";

export function PostLoginHeader({
  currentPath,
  user,
  navigateTo,
  onLogout,
  onBeforeLogout,
  sessionSlot,
  rightAction,
  headerClassName,
  containerClassName,
}: {
  currentPath: "/dashboard" | "/perfil" | "/firestore" | "/salas";
  user: UserProfile;
  navigateTo: (path: string) => void;
  onLogout: () => void;
  onBeforeLogout?: () => void;
  sessionSlot?: React.ReactNode;
  rightAction?: React.ReactNode;
  headerClassName?: string;
  containerClassName?: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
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
      if (event.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        window.requestAnimationFrame(() => {
          menuTriggerRef.current?.focus();
        });
      }
    };
    document.addEventListener("mousedown", closeMenu);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const fullName = `${user.firstName} ${user.lastName}`.trim() || "Estudiante";
  const fallbackInitials =
    `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() ||
    "SM";

  const resolvedHeaderClass =
    headerClassName ||
    "border-[#EFE5DE] bg-[#FFFDFB]/95 backdrop-blur-xl";
  const resolvedContainerClass =
    containerClassName ||
    (currentPath === "/salas"
      ? "w-full max-w-none px-3 lg:px-4"
      : "max-w-7xl px-3 sm:px-6 lg:px-8");

  return (
    <>
      <header
        className={`sticky top-0 z-30 shrink-0 border-b ${resolvedHeaderClass}`}
      >
        <div
          className={`mx-auto flex h-[68px] items-center justify-between gap-2 sm:gap-4 ${resolvedContainerClass}`}
        >
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <a
              href="/dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("/dashboard");
              }}
              className="app-focus flex shrink-0 items-center gap-2.5 rounded-lg"
              aria-label="StudyRoom, ir al panel principal"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#D32F2F] text-[#FFFFFF] shadow-sm shadow-[#D32F2F]/25">
                <Icon name="book" size={19} />
              </span>
              <span className="hidden text-lg font-extrabold tracking-tight text-[#2D1D1B] min-[420px]:inline">
                StudyRoom
              </span>
            </a>

            <nav
              aria-label="Navegación privada"
              className="flex items-center gap-1 sm:ml-2 sm:gap-1.5"
            >
              <a
                href="/dashboard"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/dashboard");
                }}
                aria-current={
                  currentPath === "/dashboard" ? "page" : undefined
                }
                className={`app-focus inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition sm:px-3 ${
                  currentPath === "/dashboard"
                    ? "bg-[#D32F2F] text-[#FFFFFF] shadow-sm"
                    : "border border-[#ECE2DA] bg-[#FAF6F2] text-[#402B29] hover:border-[#D9C6B8] hover:bg-white hover:text-[#2D1D1B]"
                }`}
              >
                <Icon name="grid" size={14} className="hidden sm:inline" />
                <span>
                  <span className="hidden md:inline">Panel de Estudio</span>
                  <span className="md:hidden">Panel</span>
                </span>
              </a>
              <a
                href="/perfil"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/perfil");
                }}
                aria-current={currentPath === "/perfil" ? "page" : undefined}
                className={`app-focus inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition sm:px-3 ${
                  currentPath === "/perfil"
                    ? "bg-[#D32F2F] text-[#FFFFFF] shadow-sm"
                    : "border border-[#ECE2DA] bg-[#FAF6F2] text-[#402B29] hover:border-[#D9C6B8] hover:bg-white hover:text-[#2D1D1B]"
                }`}
              >
                <Icon name="user" size={14} className="hidden sm:inline" />
                <span>Mi Perfil</span>
              </a>
              {canSeeFirestore && (
                <a
                  href="/firestore"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo("/firestore");
                  }}
                  aria-current={
                    currentPath === "/firestore" ? "page" : undefined
                  }
                  className={`app-focus whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition sm:px-3 ${
                    currentPath === "/firestore"
                      ? "bg-[#D32F2F] text-[#FFFFFF] shadow-sm"
                      : "border border-[#ECE2DA] bg-[#FAF6F2] text-[#402B29] hover:border-[#D9C6B8] hover:bg-white hover:text-[#2D1D1B]"
                  }`}
                >
                  <span className="hidden sm:inline">Estado </span>Firestore
                </a>
              )}
            </nav>

            {sessionSlot ? (
              <div className="hidden lg:flex lg:items-center">
                {sessionSlot}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {rightAction}

            <div className="relative shrink-0" ref={menuRef}>
              <button
                ref={menuTriggerRef}
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="app-focus flex min-h-[44px] items-center gap-2 rounded-full border border-[#ECE2DA] bg-white py-1 pl-3 pr-1.5 shadow-sm transition hover:border-[#D9C6B8] hover:bg-[#FAF6F2]"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Menú de cuenta de ${fullName}`}
              >
                <span className="hidden text-xs font-bold text-[#2D1D1B] sm:inline">
                  ¡Hola, {user.firstName}!
                </span>
                <span className="grid size-8 overflow-hidden place-items-center rounded-full bg-[#134E4A] text-xs font-extrabold text-[#FFFFFF] shadow-sm">
                  <AvatarBadgeContent
                    avatar={user.avatar}
                    fallback={fallbackInitials}
                  />
                </span>
                <Icon
                  name="chevron"
                  size={14}
                  className="text-[#70524F]"
                />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-12 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E6D9D0] bg-white p-1.5 shadow-2xl shadow-black/15"
                >
                  <div className="border-b border-[#F2EAE4] px-3 py-2.5">
                    <p className="truncate text-sm font-bold text-[#2D1D1B]">
                      {fullName}
                    </p>
                    {user.username && (
                      <p className="truncate text-xs font-bold text-[#991B1B]">
                        @{user.username}
                      </p>
                    )}
                    <p className="truncate text-xs text-[#70524F]">
                      {user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      navigateTo("/perfil");
                    }}
                    className="app-focus mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold text-[#2D1D1B] transition hover:bg-[#FAF6F2]"
                  >
                    <Icon name="user" size={17} /> Mi Perfil
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setLogoutModalOpen(true);
                    }}
                    className="app-focus mt-1.5 flex w-full items-center gap-3 rounded-xl border border-[#DC2626] bg-[#DC2626] px-3 py-2.5 text-left text-sm font-bold text-[#FFFFFF] shadow-sm transition-colors hover:border-[#B91C1C] hover:bg-[#B91C1C]"
                  >
                    <Icon name="logout" size={17} /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <ConfirmModal
        open={logoutModalOpen}
        title="¿Cerrar sesión?"
        description={
          <p>
            Se cerrará tu sesión actual en StudyRoom y volverás a la pantalla de
            inicio de sesión.
          </p>
        }
        confirmLabel="Cerrar sesión"
        cancelLabel="Cancelar"
        destructive
        returnFocusToRef={menuTriggerRef}
        onCancel={() => setLogoutModalOpen(false)}
        onConfirm={() => {
          setLogoutModalOpen(false);
          onBeforeLogout?.();
          onLogout();
        }}
      />
    </>
  );
}
