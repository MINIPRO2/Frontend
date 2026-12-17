export interface RoomDeviceIconProps {
  kind: "audio" | "video";
  enabled: boolean;
  size?: number;
  className?: string;
}

/**
 * Iconos SVG internos para micrófono y cámara (especificación Sprint 4 — sin librerías externas).
 */
export function RoomDeviceIcon({
  kind,
  enabled,
  size = 16,
  className,
}: RoomDeviceIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {kind === "audio" ? (
        <>
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6" />
        </>
      ) : (
        <>
          <rect x="2" y="5" width="14" height="14" rx="3" />
          <path d="m16 10 6-4v12l-6-4" />
        </>
      )}
      {!enabled && <path d="m2 2 20 20" />}
    </svg>
  );
}
