import { useEffect, useState } from "react";

export interface UseSpeakingDetectorOptions {
  /** Umbral de volumen sobre 255 para considerar voz activa. Por defecto: 20. */
  threshold?: number;
  /** Intervalo de muestreo en ms (80–120ms). Por defecto: 100ms. */
  intervalMs?: number;
  /** Tiempo de retención (hold/debounce) en ms antes de apagar el indicador. Por defecto: 300ms. */
  holdMs?: number;
}

const DEFAULT_THRESHOLD = 20;
const DEFAULT_INTERVAL_MS = 100;
const DEFAULT_HOLD_MS = 300;
const FFT_SIZE = 256;

type WindowWithWebkitAudioContext = Window & {
  webkitAudioContext?: typeof AudioContext;
};

/**
 * Detecta en tiempo real si un MediaStream de audio tiene voz activa
 * usando Web Audio API (AudioContext + AnalyserNode) únicamente en cliente.
 */
export function useSpeakingDetector(
  stream: MediaStream | null,
  enabled: boolean,
  options?: UseSpeakingDetectorOptions
): boolean {
  const threshold = options?.threshold ?? DEFAULT_THRESHOLD;
  const intervalMs = options?.intervalMs ?? DEFAULT_INTERVAL_MS;
  const holdMs = options?.holdMs ?? DEFAULT_HOLD_MS;

  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (!enabled || !stream) {
      setIsSpeaking(false);
      return;
    }

    const audioTracks = stream.getAudioTracks();
    const hasLiveTrack = audioTracks.some(
      (track) => track.readyState === "live" && track.enabled
    );
    if (!hasLiveTrack) {
      setIsSpeaking(false);
      return;
    }

    const AudioCtx =
      typeof window !== "undefined"
        ? window.AudioContext ||
          (window as WindowWithWebkitAudioContext).webkitAudioContext
        : undefined;

    if (!AudioCtx) {
      setIsSpeaking(false);
      return;
    }

    let disposed = false;
    let audioContext: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let intervalId: number | null = null;
    let speaking = false;
    let lastSpokeAt = 0;

    const resumeIfSuspended = () => {
      if (audioContext && audioContext.state === "suspended") {
        void audioContext.resume().catch(() => {
          // El navegador puede requerir interacción previa del usuario para reanudar
        });
      }
    };

    const handleTrackEnded = () => {
      const stillLive = stream
        .getAudioTracks()
        .some((track) => track.readyState === "live" && track.enabled);
      if (!stillLive && !disposed) {
        speaking = false;
        setIsSpeaking(false);
      }
    };

    try {
      audioContext = new AudioCtx();
      source = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.5;

      // Se conecta solo al AnalyserNode (nunca a audioContext.destination) para evitar eco/duplicado
      source.connect(analyser);

      resumeIfSuspended();
      window.addEventListener("pointerdown", resumeIfSuspended, {
        passive: true,
      });
      window.addEventListener("keydown", resumeIfSuspended, { passive: true });

      for (const track of audioTracks) {
        track.addEventListener("ended", handleTrackEnded);
      }

      const frequencyData = new Uint8Array(analyser.frequencyBinCount);

      intervalId = window.setInterval(() => {
        if (disposed || !analyser) return;

        const liveNow = stream
          .getAudioTracks()
          .some((track) => track.readyState === "live" && track.enabled);
        if (!liveNow) {
          if (speaking) {
            speaking = false;
            setIsSpeaking(false);
          }
          return;
        }

        if (audioContext && audioContext.state === "suspended") {
          resumeIfSuspended();
        }

        analyser.getByteFrequencyData(frequencyData);

        let sum = 0;
        for (let i = 0; i < frequencyData.length; i += 1) {
          sum += frequencyData[i];
        }
        const average =
          frequencyData.length > 0 ? sum / frequencyData.length : 0;

        const now = Date.now();
        if (average >= threshold) {
          lastSpokeAt = now;
          if (!speaking) {
            speaking = true;
            setIsSpeaking(true);
          }
        } else if (speaking && now - lastSpokeAt >= holdMs) {
          speaking = false;
          setIsSpeaking(false);
        }
      }, intervalMs);
    } catch {
      setIsSpeaking(false);
    }

    return () => {
      disposed = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      window.removeEventListener("pointerdown", resumeIfSuspended);
      window.removeEventListener("keydown", resumeIfSuspended);
      for (const track of audioTracks) {
        track.removeEventListener("ended", handleTrackEnded);
      }
      try {
        source?.disconnect();
      } catch {
        // Ignora errores si el nodo ya estaba desconectado
      }
      try {
        analyser?.disconnect();
      } catch {
        // Ignora errores si el nodo ya estaba desconectado
      }
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close().catch(() => {
          // Ignora errores si el contexto ya estaba cerrado
        });
      }
      setIsSpeaking(false);
    };
  }, [stream, enabled, threshold, intervalMs, holdMs]);

  return isSpeaking;
}
