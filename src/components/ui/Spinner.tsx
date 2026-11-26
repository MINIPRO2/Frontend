export function Spinner({
  size = "sm",
  tone = "light",
}: {
  size?: "sm" | "md";
  tone?: "light" | "brand";
}) {
  const sizeClass = size === "md" ? "size-5" : "size-4";
  const toneClass =
    tone === "brand"
      ? "border-indigo-500 border-t-transparent"
      : "border-white/40 border-t-white";

  return (
    <span
      className={`${sizeClass} inline-block shrink-0 animate-spin rounded-full border-2 ${toneClass}`}
      aria-hidden="true"
    />
  );
}
