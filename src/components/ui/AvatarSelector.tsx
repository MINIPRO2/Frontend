import { AvatarBadgeContent, isAvatarUrl } from "./AvatarBadge";

export const AVATAR_OPTIONS = [
  { id: "INI", label: "Iniciales", badge: "IN" },
  { id: "🎓", label: "Académico", badge: "🎓" },
  { id: "🚀", label: "Explorador", badge: "🚀" },
  { id: "📚", label: "Lector", badge: "📚" },
  { id: "💡", label: "Innovador", badge: "💡" },
  { id: "⚡", label: "Constante", badge: "⚡" },
];

export const GOOGLE_PHOTO_AVATAR_ID = "GOOGLE_PHOTO";

export function resolveAvatarValue(
  choice: string,
  initials: string,
  googlePhotoUrl?: string | null
): string {
  if (choice === GOOGLE_PHOTO_AVATAR_ID && isAvatarUrl(googlePhotoUrl)) {
    return googlePhotoUrl!.trim();
  }
  if (choice === "INI") {
    return initials;
  }
  return choice;
}

export function AvatarSelector({
  value,
  onChange,
  initials,
  googlePhotoUrl,
  legend = "Elige tu avatar",
  className = "mb-5",
}: {
  value: string;
  onChange: (choice: string) => void;
  initials: string;
  googlePhotoUrl?: string | null;
  legend?: string;
  className?: string;
}) {
  const hasGooglePhoto = isAvatarUrl(googlePhotoUrl);

  const items = hasGooglePhoto
    ? [
        {
          id: GOOGLE_PHOTO_AVATAR_ID,
          label: "Foto Google",
          badge: googlePhotoUrl!.trim(),
        },
        ...AVATAR_OPTIONS,
      ]
    : AVATAR_OPTIONS;

  return (
    <fieldset className={className}>
      <legend className="mb-2 block text-sm font-bold text-slate-200">
        {legend}
      </legend>
      <div
        className={`grid grid-cols-3 gap-2 ${
          hasGooglePhoto ? "sm:grid-cols-4" : "sm:grid-cols-6"
        }`}
      >
        {items.map((item) => {
          const isSelected = value === item.id;
          const preview =
            item.id === "INI"
              ? initials
              : item.id === GOOGLE_PHOTO_AVATAR_ID
                ? item.badge
                : item.badge;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              aria-pressed={isSelected}
              aria-label={`Avatar ${item.label}`}
              className={`app-focus flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-xs font-semibold transition ${
                isSelected
                  ? "border-indigo-500 bg-indigo-50 text-indigo-300 ring-2 ring-indigo-500/30"
                  : "border-slate-600 bg-white text-slate-300 hover:border-slate-500"
              }`}
            >
              <span className="grid size-8 overflow-hidden place-items-center rounded-lg bg-gradient-to-br from-indigo-400 to-violet-600 text-xs font-bold text-white">
                <AvatarBadgeContent avatar={preview} fallback={initials} />
              </span>
              <span className="w-full truncate text-center text-[11px]">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
