import { useCallback, useEffect, useRef, useState } from "react";
import { useSpeakingDetector } from "../../hooks/useSpeakingDetector";
import {
  RemotePeerConnectionStatus,
  RoomAvDevices,
  RoomParticipantRole,
} from "../../types/room";
import { AvatarBadgeContent } from "../ui/AvatarBadge";
import { Icon } from "../ui/Icon";
import { RoomDeviceIcon } from "./RoomDeviceIcon";

export interface LiveGridParticipant {
  socketId: string;
  uid: string;
  name: string;
  username: string | null;
  avatar: string | null;
  role: RoomParticipantRole;
  isHost: boolean;
  isSelf: boolean;
  devices: RoomAvDevices;
}

export interface ParticipantVideoCardProps {
  participant: LiveGridParticipant;
  videoStream: MediaStream | null;
  audioStream: MediaStream | null;
  connectionStatus?: RemotePeerConnectionStatus;
  remoteVolume: number;
  remoteAudioMuted: boolean;
  compact?: boolean;
}

function getInitials(label: string): string {
  const cleaned = label.replace(/^@/, "").trim();
  if (!cleaned) return "SR";
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function ParticipantVideoCard({
  participant,
  videoStream,
  audioStream,
  connectionStatus,
  remoteVolume,
  remoteAudioMuted,
  compact = false,
}: ParticipantVideoCardProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);

  const shouldShowVideo = Boolean(participant.devices.video && videoStream);
  const isSpeaking = useSpeakingDetector(
    audioStream,
    participant.devices.audio
  );

  // Reinicia transición de video cada vez que se apaga la cámara o cambia el stream
  useEffect(() => {
    if (!shouldShowVideo) {
      setIsVideoPlaying(false);
    }
  }, [shouldShowVideo, videoStream]);

  // Vincula el stream de video al elemento <video muted autoPlay playsInline>
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!shouldShowVideo || !videoEl || !videoStream) return;

    if (videoEl.srcObject !== videoStream) {
      videoEl.srcObject = videoStream;
    }

    const markPlayingIfReady = () => {
      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        setIsVideoPlaying(true);
      }
    };

    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        // El video siempre está silenciado; ignora AbortError al desmontar rápido
      });
    }

    markPlayingIfReady();

    return () => {
      if (videoEl.srcObject === videoStream) {
        videoEl.srcObject = null;
      }
    };
  }, [shouldShowVideo, videoStream]);

  // Reproduce el audio remoto en un elemento <audio> independiente del <video>
  useEffect(() => {
    if (participant.isSelf) return;
    const audioEl = audioRef.current;
    if (!audioEl) return;

    audioEl.volume = Math.max(0, Math.min(1, remoteVolume));
    audioEl.muted = remoteAudioMuted;
  }, [participant.isSelf, remoteVolume, remoteAudioMuted]);

  const attemptAudioPlayback = useCallback(async () => {
    const audioEl = audioRef.current;
    if (!audioEl || !audioStream) return;

    try {
      await audioEl.play();
      setAudioPlaybackBlocked(false);
    } catch (err) {
      const name =
        err && typeof err === "object" && "name" in err
          ? String((err as { name?: unknown }).name || "")
          : "";
      if (name === "NotAllowedError") {
        setAudioPlaybackBlocked(true);
      }
    }
  }, [audioStream]);

  useEffect(() => {
    if (participant.isSelf) return;
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (!audioStream) {
      if (audioEl.srcObject) {
        audioEl.srcObject = null;
      }
      setAudioPlaybackBlocked(false);
      return;
    }

    if (audioEl.srcObject !== audioStream) {
      audioEl.srcObject = audioStream;
    }

    audioEl.volume = Math.max(0, Math.min(1, remoteVolume));
    audioEl.muted = remoteAudioMuted;

    if (participant.devices.audio && !remoteAudioMuted) {
      void attemptAudioPlayback();
    } else if (!participant.devices.audio) {
      setAudioPlaybackBlocked(false);
    }
  }, [
    participant.isSelf,
    participant.devices.audio,
    audioStream,
    remoteVolume,
    remoteAudioMuted,
    attemptAudioPlayback,
  ]);

  const micStatusText = participant.devices.audio
    ? "Micrófono activo"
    : "Micrófono silenciado";
  const camStatusText = participant.devices.video
    ? "Cámara activa"
    : "Cámara apagada";

  const accessibleCardLabel = `Video de ${participant.name}, micrófono ${
    participant.devices.audio ? "activo" : "silenciado"
  }, cámara ${participant.devices.video ? "activa" : "apagada"}`;

  const roleLine = participant.isSelf
    ? `Tú · ${participant.role}`
    : participant.role;

  return (
    <li
      aria-label={accessibleCardLabel}
      data-speaking={isSpeaking ? "true" : "false"}
      className={`flex h-full w-full min-w-0 min-h-0 flex-col overflow-hidden rounded-[16px] border-2 bg-[#FFFDFB] transition-[border-color,box-shadow] duration-150 ${
        isSpeaking
          ? "border-[#FF2E2E] shadow-[0_0_16px_rgba(255,46,46,0.75)]"
          : "border-[#EFE3DD] shadow-sm hover:border-[#D6B9B1]"
      }`}
    >
      {/* Área exclusiva para video/avatar: llena el 100% de la altura restante de la celda */}
      <div
        className={`room-camera-off-surface relative flex-1 w-full h-full overflow-hidden lg:min-h-0 ${
          compact
            ? "min-h-[132px] sm:min-h-[168px]"
            : "min-h-[176px] sm:min-h-[210px]"
        }`}
      >
        {/* Superficie de cámara apagada con avatar centrado */}
        <div
          className="absolute inset-0 flex items-center justify-center p-3"
          aria-hidden="true"
        >
          <span
            className={`grid place-items-center overflow-hidden rounded-full font-extrabold shadow-sm ring-4 ring-white/60 ${
              compact
                ? "size-12 text-base sm:size-14 sm:text-lg"
                : "size-16 text-lg sm:size-[72px] sm:text-xl"
            } ${
              participant.isSelf
                ? "bg-[#134E4A] text-[#FFFFFF]"
                : "bg-[#FFFFFF] text-[#553B38]"
            }`}
          >
            <AvatarBadgeContent
              avatar={participant.avatar}
              fallback={getInitials(participant.name)}
            />
          </span>
        </div>

        {/* Video en vivo: fondo #2D1D1B, opacidad 0% -> 100% (150ms motion-safe), object-cover, scaleX(-1) solo propio */}
        {shouldShowVideo && (
          <div
            className={`absolute inset-0 bg-[#2D1D1B] motion-safe:transition-opacity motion-safe:duration-150 ${
              isVideoPlaying ? "opacity-100" : "opacity-0"
            }`}
          >
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              aria-hidden="true"
              onPlaying={(e) => {
                if (e.currentTarget.videoWidth > 0) {
                  setIsVideoPlaying(true);
                }
              }}
              onLoadedData={(e) => {
                if (
                  !e.currentTarget.paused &&
                  e.currentTarget.videoWidth > 0
                ) {
                  setIsVideoPlaying(true);
                }
              }}
              onResize={(e) => {
                if (
                  !e.currentTarget.paused &&
                  e.currentTarget.videoWidth > 0
                ) {
                  setIsVideoPlaying(true);
                }
              }}
              className="absolute inset-0 h-full w-full bg-[#2D1D1B] object-cover"
              style={
                participant.isSelf
                  ? { transform: "scaleX(-1)" }
                  : undefined
              }
            />
          </div>
        )}

        {/* Audio remoto independiente del elemento <video> (WCAG / autoplay) */}
        {!participant.isSelf && (
          <audio ref={audioRef} autoPlay playsInline className="sr-only" />
        )}

        {/* Estado de conexión P2P superpuesto sin alterar la altura de la tarjeta */}
        {!participant.isSelf && connectionStatus === "connecting" && (
          <p className="absolute left-2.5 top-2.5 z-10 max-w-[calc(100%-20px)] truncate rounded-full border border-[#EFE3DD] bg-[#FFFDFB]/95 px-2.5 py-1 text-[11px] leading-[14px] font-bold text-[#70524F] shadow-sm backdrop-blur-sm">
            Conectando audio y video…
          </p>
        )}

        {!participant.isSelf && connectionStatus === "failed" && (
          <p
            role="alert"
            className="absolute inset-x-2.5 top-2.5 z-10 rounded-xl border border-[#E6B6AD] bg-[#FFF1EE]/95 px-2.5 py-1.5 text-[11px] leading-[15px] font-semibold text-[#991B1B] shadow-sm backdrop-blur-sm"
          >
            Sin conexión de audio y video. Recarga la sala o sigue en el chat.
          </p>
        )}

        {/* Botón de desbloqueo si el navegador bloqueó la reproducción automática de audio */}
        {!participant.isSelf && audioPlaybackBlocked && !remoteAudioMuted && (
          <button
            type="button"
            onClick={() => void attemptAudioPlayback()}
            aria-label={`Permitir sonido de ${participant.name}`}
            className="app-focus absolute bottom-2.5 right-2.5 z-10 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#669681] bg-[#E9F7EE] px-3.5 py-2 text-[12px] leading-[16.5px] font-bold text-[#176044] shadow-sm transition-colors hover:bg-[#D5ECDF]"
          >
            <Icon name="volume2" size={14} />
            <span>Permitir sonido</span>
          </button>
        )}
      </div>

      {/* Metadatos del participante (shrink-0 en la parte inferior) */}
      {compact ? (
        <div className="shrink-0 border-t border-[#EFE3DD]/70 bg-[#FFFDFB] px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] leading-[16px] font-extrabold text-[#2D1D1B]">
                {participant.name}
              </p>
              <p className="truncate text-[11px] leading-[14px] font-medium text-[#70524F]">
                {roleLine}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span
                title={micStatusText}
                className={`inline-flex size-6 items-center justify-center rounded-full ${
                  participant.devices.audio
                    ? "bg-[#E9F7EE] text-[#176044]"
                    : "bg-[#F5EBE6] text-[#553B38]"
                }`}
              >
                <RoomDeviceIcon
                  kind="audio"
                  enabled={participant.devices.audio}
                  size={14}
                />
                <span className="sr-only">{micStatusText}</span>
              </span>

              <span
                title={camStatusText}
                className={`inline-flex size-6 items-center justify-center rounded-full ${
                  participant.devices.video
                    ? "bg-[#E9F7EE] text-[#176044]"
                    : "bg-[#F5EBE6] text-[#553B38]"
                }`}
              >
                <RoomDeviceIcon
                  kind="video"
                  enabled={participant.devices.video}
                  size={14}
                />
                <span className="sr-only">{camStatusText}</span>
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="shrink-0 border-t border-[#EFE3DD]/70 bg-[#FFFDFB] px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex min-w-0 items-baseline gap-2">
              <p className="min-w-0 truncate text-[13px] leading-[18px] font-extrabold text-[#2D1D1B] sm:text-[14px] sm:leading-[19.25px]">
                {participant.name}
              </p>
              <span className="shrink-0 text-[12px] leading-[16.5px] font-medium text-[#70524F] sm:text-[13px]">
                {roleLine}
              </span>
            </div>

            {/* Badges de estado AV */}
            <div className="flex flex-wrap items-center gap-[6px]">
              <span
                className={`inline-flex items-center gap-[5px] rounded-full px-[8px] py-[3px] text-[11px] leading-[15px] font-bold sm:text-[12px] sm:leading-[16px] ${
                  participant.devices.audio
                    ? "bg-[#E9F7EE] text-[#176044]"
                    : "bg-[#F5EBE6] text-[#553B38]"
                }`}
              >
                <RoomDeviceIcon
                  kind="audio"
                  enabled={participant.devices.audio}
                  size={14}
                />
                <span>{micStatusText}</span>
              </span>

              <span
                className={`inline-flex items-center gap-[5px] rounded-full px-[8px] py-[3px] text-[11px] leading-[15px] font-bold sm:text-[12px] sm:leading-[16px] ${
                  participant.devices.video
                    ? "bg-[#E9F7EE] text-[#176044]"
                    : "bg-[#F5EBE6] text-[#553B38]"
                }`}
              >
                <RoomDeviceIcon
                  kind="video"
                  enabled={participant.devices.video}
                  size={14}
                />
                <span>{camStatusText}</span>
              </span>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
