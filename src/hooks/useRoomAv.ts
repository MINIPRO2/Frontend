import { MutableRefObject, useCallback, useEffect, useRef, useState } from "react";
import { fetchIceServersApi } from "../services/api";
import {
  RoomRealtimeClient,
  WebRtcAnswerEvent,
  WebRtcIceCandidateEvent,
  WebRtcOfferEvent,
} from "../services/realtime";
import {
  RemotePeerConnectionStatus,
  RoomAvDevices,
  RoomParticipant,
} from "../types/room";

export type AvDeviceKind = "audio" | "video";

export interface RemotePeerMediaState {
  socketId: string;
  audioStream: MediaStream | null;
  videoStream: MediaStream | null;
  connectionStatus: RemotePeerConnectionStatus;
}

export interface UseRoomAvOptions {
  roomId: string | null;
  token: string;
  realtimeClient: RoomRealtimeClient | null;
  localSocketId: string | null;
  remoteParticipants: RoomParticipant[];
  iceServersFromJoin?: RTCIceServer[] | null;
  onAnnounce?: (message: string) => void;
}

export interface UseRoomAvResult {
  devices: RoomAvDevices;
  devicesRef: MutableRefObject<RoomAvDevices>;
  pending: { audio: boolean; video: boolean };
  pendingNotice: string | null;
  mediaError: string | null;
  clearMediaError: () => void;
  localAudioStream: MediaStream | null;
  localVideoStream: MediaStream | null;
  remotePeers: Record<string, RemotePeerMediaState>;
  toggleDevice: (kind: AvDeviceKind) => Promise<void>;
  stopAllMediaAndConnections: () => void;
}

interface InternalPeerRecord {
  socketId: string;
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIceCandidates: RTCIceCandidateInit[];
  audioTransceiver: RTCRtpTransceiver | null;
  videoTransceiver: RTCRtpTransceiver | null;
  audioStream: MediaStream | null;
  videoStream: MediaStream | null;
  connectionStatus: RemotePeerConnectionStatus;
  disconnectTimer: number | null;
  fallbackOfferTimer: number | null;
  iceRestartAttempted: boolean;
  hasNegotiatedOnce: boolean;
}

const DEFAULT_STUN_FALLBACK: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

function sanitizeIceServers(servers: RTCIceServer[]): RTCIceServer[] {
  const valid = servers.filter((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    const hasTurnUrl = urls.some(
      (u) => typeof u === "string" && /^turns?:/i.test(u.trim())
    );
    if (hasTurnUrl) {
      return Boolean(
        typeof server.username === "string" &&
          server.username.trim() &&
          typeof server.credential === "string" &&
          server.credential.trim()
      );
    }
    return urls.length > 0;
  });
  return valid.length > 0 ? valid : DEFAULT_STUN_FALLBACK;
}

function getDeviceLabelArticle(kind: AvDeviceKind): string {
  return kind === "audio" ? "el micrófono" : "la cámara";
}

function getPendingPermissionCopy(kind: AvDeviceKind): string {
  return kind === "audio"
    ? "Esperando permiso del navegador para usar el micrófono…"
    : "Esperando permiso del navegador para usar la cámara…";
}

function mapMediaErrorToSpanishCopy(err: unknown, kind: AvDeviceKind): string {
  const deviceLabel = getDeviceLabelArticle(kind);
  const errorName =
    err && typeof err === "object" && "name" in err
      ? String((err as { name?: unknown }).name || "")
      : "";

  if (
    errorName === "NotAllowedError" ||
    errorName === "PermissionDeniedError" ||
    errorName === "SecurityError"
  ) {
    return `No se pudo activar ${deviceLabel}. Abre los permisos del sitio junto a la barra de direcciones, permite el acceso y vuelve a intentarlo. Puedes seguir usando el chat.`;
  }

  if (
    errorName === "NotFoundError" ||
    errorName === "DevicesNotFoundError" ||
    errorName === "MediaDevicesUnsupported"
  ) {
    return `No se pudo activar ${deviceLabel}. Conecta un dispositivo y vuelve a intentarlo. Puedes seguir usando el chat.`;
  }

  if (errorName === "NotReadableError" || errorName === "TrackStartError") {
    return `No se pudo activar ${deviceLabel} porque otra aplicación lo está usando. Ciérrala y vuelve a intentarlo. Puedes seguir usando el chat.`;
  }

  return `No se pudo activar ${deviceLabel}. Revisa tus permisos o dispositivo y vuelve a intentarlo. Puedes seguir usando el chat.`;
}

function findTransceiverByKind(
  pc: RTCPeerConnection,
  kind: AvDeviceKind
): RTCRtpTransceiver | null {
  for (const transceiver of pc.getTransceivers()) {
    const senderKind = transceiver.sender.track?.kind;
    const receiverKind = transceiver.receiver.track?.kind;
    if (senderKind === kind || receiverKind === kind) {
      return transceiver;
    }
  }
  return null;
}

export function useRoomAv({
  roomId,
  token,
  realtimeClient,
  localSocketId,
  remoteParticipants,
  iceServersFromJoin,
  onAnnounce,
}: UseRoomAvOptions): UseRoomAvResult {
  const [devices, setDevices] = useState<RoomAvDevices>({
    audio: false,
    video: false,
  });
  const [pending, setPending] = useState<{ audio: boolean; video: boolean }>({
    audio: false,
    video: false,
  });
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [localAudioStream, setLocalAudioStream] = useState<MediaStream | null>(
    null
  );
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(
    null
  );
  const [remotePeers, setRemotePeers] = useState<
    Record<string, RemotePeerMediaState>
  >({});

  const devicesRef = useRef<RoomAvDevices>({ audio: false, video: false });
  const pendingRef = useRef<{ audio: boolean; video: boolean }>({
    audio: false,
    video: false,
  });
  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localVideoTrackRef = useRef<MediaStreamTrack | null>(null);
  const peersRef = useRef<Map<string, InternalPeerRecord>>(new Map());
  const peerCreationInFlightRef = useRef<
    Map<string, Promise<InternalPeerRecord | null>>
  >(new Map());
  const iceServersRef = useRef<RTCIceServer[] | null>(null);
  const iceServersPromiseRef = useRef<Promise<RTCIceServer[]> | null>(null);
  const lastLocalSocketIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const roomIdRef = useRef(roomId);
  roomIdRef.current = roomId;
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const clientRef = useRef(realtimeClient);
  clientRef.current = realtimeClient;
  const localSocketIdRef = useRef(localSocketId);
  localSocketIdRef.current = localSocketId;
  const onAnnounceRef = useRef(onAnnounce);
  onAnnounceRef.current = onAnnounce;

  const clearMediaError = useCallback(() => {
    setMediaError(null);
  }, []);

  const syncRemotePeersSnapshot = useCallback(() => {
    if (!mountedRef.current) return;
    const next: Record<string, RemotePeerMediaState> = {};
    for (const [socketId, rec] of peersRef.current.entries()) {
      next[socketId] = {
        socketId,
        audioStream: rec.audioStream,
        videoStream: rec.videoStream,
        connectionStatus: rec.connectionStatus,
      };
    }
    setRemotePeers(next);
  }, []);

  const closeSinglePeer = useCallback(
    (remoteSocketId: string, shouldSync = true) => {
      const existing = peersRef.current.get(remoteSocketId);
      if (!existing) return;

      if (existing.disconnectTimer !== null) {
        window.clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = null;
      }
      if (existing.fallbackOfferTimer !== null) {
        window.clearTimeout(existing.fallbackOfferTimer);
        existing.fallbackOfferTimer = null;
      }

      existing.pc.onicecandidate = null;
      existing.pc.ontrack = null;
      existing.pc.onnegotiationneeded = null;
      existing.pc.oniceconnectionstatechange = null;
      existing.pc.onconnectionstatechange = null;

      try {
        existing.pc.close();
      } catch {
        // Ignora errores si la conexión ya estaba cerrada
      }

      peersRef.current.delete(remoteSocketId);
      peerCreationInFlightRef.current.delete(remoteSocketId);

      if (shouldSync) {
        syncRemotePeersSnapshot();
      }
    },
    [syncRemotePeersSnapshot]
  );

  const closeAllPeers = useCallback(
    (shouldSync = true) => {
      const ids = Array.from(peersRef.current.keys());
      for (const id of ids) {
        closeSinglePeer(id, false);
      }
      peerCreationInFlightRef.current.clear();
      if (shouldSync) {
        syncRemotePeersSnapshot();
      }
    },
    [closeSinglePeer, syncRemotePeersSnapshot]
  );

  const stopLocalTrack = useCallback((kind: AvDeviceKind) => {
    const ref = kind === "audio" ? localAudioTrackRef : localVideoTrackRef;
    const track = ref.current;
    ref.current = null;
    if (track) {
      track.onended = null;
      try {
        track.stop();
      } catch {
        // Ignora si la pista ya estaba detenida
      }
    }
    if (kind === "audio" && mountedRef.current) {
      setLocalAudioStream(null);
    }
    if (kind === "video" && mountedRef.current) {
      setLocalVideoStream(null);
    }
  }, []);

  const stopAllMediaAndConnections = useCallback(() => {
    stopLocalTrack("audio");
    stopLocalTrack("video");
    closeAllPeers(true);
    devicesRef.current = { audio: false, video: false };
    pendingRef.current = { audio: false, video: false };
    if (mountedRef.current) {
      setDevices({ audio: false, video: false });
      setPending({ audio: false, video: false });
      setPendingNotice(null);
      setLocalAudioStream(null);
      setLocalVideoStream(null);
    }
  }, [closeAllPeers, stopLocalTrack]);

  // Recibe configuración ICE entregada directamente en el ack de join-room
  useEffect(() => {
    if (Array.isArray(iceServersFromJoin) && iceServersFromJoin.length > 0) {
      iceServersRef.current = iceServersFromJoin;
    }
  }, [iceServersFromJoin]);

  // Carga proactiva de servidores ICE (STUN/TURN) vía endpoint REST autenticado
  useEffect(() => {
    if (!roomId || !token) return;
    let active = true;
    const promise = fetchIceServersApi(token)
      .then((servers) => {
        if (active && Array.isArray(servers) && servers.length > 0) {
          iceServersRef.current = servers;
          return servers;
        }
        return iceServersRef.current || DEFAULT_STUN_FALLBACK;
      })
      .catch(() => iceServersRef.current || DEFAULT_STUN_FALLBACK);

    iceServersPromiseRef.current = promise;
    return () => {
      active = false;
    };
  }, [roomId, token]);

  const resolveIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    if (iceServersRef.current && iceServersRef.current.length > 0) {
      return iceServersRef.current;
    }
    if (iceServersPromiseRef.current) {
      try {
        const fetched = await iceServersPromiseRef.current;
        if (Array.isArray(fetched) && fetched.length > 0) {
          iceServersRef.current = fetched;
          return fetched;
        }
      } catch {
        // Continúa con respaldo STUN
      }
    }
    if (tokenRef.current) {
      try {
        const fetched = await fetchIceServersApi(tokenRef.current);
        if (Array.isArray(fetched) && fetched.length > 0) {
          iceServersRef.current = fetched;
          return fetched;
        }
      } catch {
        // Continúa con respaldo STUN
      }
    }
    return DEFAULT_STUN_FALLBACK;
  }, []);

  const flushPendingIceCandidates = useCallback(
    async (record: InternalPeerRecord) => {
      if (
        !record.pc.remoteDescription ||
        !record.pc.remoteDescription.type ||
        record.pendingIceCandidates.length === 0
      ) {
        return;
      }

      const queued = record.pendingIceCandidates.splice(0);
      for (const candidateInit of queued) {
        try {
          await record.pc.addIceCandidate(new RTCIceCandidate(candidateInit));
        } catch {
          // Descarta candidatos obsoletos si hubo rollback o reinicio ICE
        }
      }
    },
    []
  );

  const syncPeerSendersWithLocalTracks = useCallback(
    async (record: InternalPeerRecord) => {
      const pc = record.pc;
      if (pc.signalingState === "closed") return;

      const audioTransceiver =
        record.audioTransceiver || findTransceiverByKind(pc, "audio");
      const videoTransceiver =
        record.videoTransceiver || findTransceiverByKind(pc, "video");

      record.audioTransceiver = audioTransceiver;
      record.videoTransceiver = videoTransceiver;

      const localAudio = localAudioTrackRef.current;
      const localVideo = localVideoTrackRef.current;

      if (audioTransceiver) {
        if (
          audioTransceiver.direction === "recvonly" ||
          audioTransceiver.direction === "inactive"
        ) {
          audioTransceiver.direction = "sendrecv";
        }
        if (audioTransceiver.sender.track !== localAudio) {
          try {
            await audioTransceiver.sender.replaceTrack(localAudio);
          } catch {
            // Si el sender aún no acepta replaceTrack, continúa
          }
        }
      } else if (localAudio) {
        record.audioTransceiver = pc.addTransceiver(localAudio, {
          direction: "sendrecv",
        });
      }

      if (videoTransceiver) {
        if (
          videoTransceiver.direction === "recvonly" ||
          videoTransceiver.direction === "inactive"
        ) {
          videoTransceiver.direction = "sendrecv";
        }
        if (videoTransceiver.sender.track !== localVideo) {
          try {
            await videoTransceiver.sender.replaceTrack(localVideo);
          } catch {
            // Si el sender aún no acepta replaceTrack, continúa
          }
        }
      } else if (localVideo) {
        record.videoTransceiver = pc.addTransceiver(localVideo, {
          direction: "sendrecv",
        });
      }
    },
    []
  );

  const sendOfferForPeer = useCallback(
    async (record: InternalPeerRecord, options?: RTCOfferOptions) => {
      const currentRoomId = roomIdRef.current;
      const client = clientRef.current;
      if (!currentRoomId || !client) return;
      if (record.pc.signalingState === "closed") return;

      try {
        record.makingOffer = true;
        if (record.pc.signalingState !== "stable") return;

        const offer = await record.pc.createOffer(options);
        if (record.pc.signalingState !== "stable") return;

        await record.pc.setLocalDescription(offer);
        if (record.pc.localDescription) {
          client.sendWebRtcOffer({
            roomId: currentRoomId,
            to: record.socketId,
            offer: record.pc.localDescription.toJSON(),
          });
        }
      } catch {
        // Ignora abortos si la conexión se cerró durante la negociación
      } finally {
        record.makingOffer = false;
      }
    },
    []
  );

  const ensurePeerConnection = useCallback(
    async (
      remoteSocketId: string,
      initiateIfImpolite: boolean
    ): Promise<InternalPeerRecord | null> => {
      const mySocketId =
        localSocketIdRef.current || clientRef.current?.getSocketId() || null;
      const currentRoomId = roomIdRef.current;
      if (!mySocketId || !currentRoomId || remoteSocketId === mySocketId) {
        return null;
      }

      const existing = peersRef.current.get(remoteSocketId);
      if (existing && existing.pc.signalingState !== "closed") {
        return existing;
      }

      const inFlight = peerCreationInFlightRef.current.get(remoteSocketId);
      if (inFlight) {
        return inFlight;
      }

      const createPromise = (async (): Promise<InternalPeerRecord | null> => {
        const iceServers = await resolveIceServers();
        const activeSocketId =
          localSocketIdRef.current || clientRef.current?.getSocketId() || null;
        if (
          !mountedRef.current ||
          roomIdRef.current !== currentRoomId ||
          activeSocketId !== mySocketId
        ) {
          return null;
        }

        const alreadyCreated = peersRef.current.get(remoteSocketId);
        if (alreadyCreated && alreadyCreated.pc.signalingState !== "closed") {
          return alreadyCreated;
        }

        const polite = mySocketId.localeCompare(remoteSocketId) < 0;
        const pc = new RTCPeerConnection({
          iceServers: sanitizeIceServers(iceServers),
          iceCandidatePoolSize: 4,
        });

        const record: InternalPeerRecord = {
          socketId: remoteSocketId,
          pc,
          polite,
          makingOffer: false,
          ignoreOffer: false,
          isSettingRemoteAnswerPending: false,
          pendingIceCandidates: [],
          audioTransceiver: null,
          videoTransceiver: null,
          audioStream: null,
          videoStream: null,
          connectionStatus: "connecting",
          disconnectTimer: null,
          fallbackOfferTimer: null,
          iceRestartAttempted: false,
          hasNegotiatedOnce: false,
        };

        peersRef.current.set(remoteSocketId, record);
        syncRemotePeersSnapshot();

        pc.onicecandidate = (event) => {
          const activeRoom = roomIdRef.current;
          const client = clientRef.current;
          if (!event.candidate || !activeRoom || !client) return;
          client.sendWebRtcIceCandidate({
            roomId: activeRoom,
            to: remoteSocketId,
            candidate: event.candidate.toJSON(),
          });
        };

        pc.ontrack = (event) => {
          const track = event.track;
          if (!track || peersRef.current.get(remoteSocketId) !== record) return;

          const updateStream = () => {
            if (peersRef.current.get(remoteSocketId) !== record) return;
            if (track.kind === "audio") {
              record.audioStream = new MediaStream([track]);
            } else if (track.kind === "video") {
              record.videoStream = new MediaStream([track]);
            }
            syncRemotePeersSnapshot();
          };

          updateStream();
          track.onunmute = () => {
            updateStream();
          };
        };

        const evaluateConnectionState = () => {
          if (peersRef.current.get(remoteSocketId) !== record) return;
          const connState = pc.connectionState;
          const iceState = pc.iceConnectionState;

          if (
            connState === "connected" ||
            iceState === "connected" ||
            iceState === "completed"
          ) {
            if (record.disconnectTimer !== null) {
              window.clearTimeout(record.disconnectTimer);
              record.disconnectTimer = null;
            }
            record.iceRestartAttempted = false;
            if (record.connectionStatus !== "connected") {
              record.connectionStatus = "connected";
              syncRemotePeersSnapshot();
            }
            return;
          }

          if (connState === "failed" || iceState === "failed") {
            if (record.disconnectTimer !== null) {
              window.clearTimeout(record.disconnectTimer);
              record.disconnectTimer = null;
            }
            if (!record.iceRestartAttempted && !record.polite) {
              record.iceRestartAttempted = true;
              record.connectionStatus = "connecting";
              syncRemotePeersSnapshot();
              if (typeof pc.restartIce === "function") {
                pc.restartIce();
              }
              void sendOfferForPeer(record, { iceRestart: true });
              return;
            }
            if (record.connectionStatus !== "failed") {
              record.connectionStatus = "failed";
              syncRemotePeersSnapshot();
            }
            return;
          }

          if (connState === "disconnected" || iceState === "disconnected") {
            if (record.disconnectTimer === null) {
              record.disconnectTimer = window.setTimeout(() => {
                record.disconnectTimer = null;
                if (peersRef.current.get(remoteSocketId) !== record) return;
                if (
                  pc.connectionState === "disconnected" ||
                  pc.iceConnectionState === "disconnected"
                ) {
                  if (!record.iceRestartAttempted && !record.polite) {
                    record.iceRestartAttempted = true;
                    if (typeof pc.restartIce === "function") {
                      pc.restartIce();
                    }
                    void sendOfferForPeer(record, { iceRestart: true });
                  } else {
                    record.connectionStatus = "failed";
                    syncRemotePeersSnapshot();
                  }
                }
              }, 4500);
            }
            return;
          }

          if (
            (connState === "connecting" ||
              connState === "new" ||
              iceState === "checking" ||
              iceState === "new") &&
            record.connectionStatus !== "connecting"
          ) {
            record.connectionStatus = "connecting";
            syncRemotePeersSnapshot();
          }
        };

        pc.onconnectionstatechange = evaluateConnectionState;
        pc.oniceconnectionstatechange = evaluateConnectionState;

        pc.onnegotiationneeded = () => {
          void sendOfferForPeer(record);
        };

        if (initiateIfImpolite && !polite) {
          // El par impolite pre-asigna ambos transceivers sendrecv para evitar renegociaciones al togglear mic/cámara
          record.audioTransceiver = pc.addTransceiver(
            localAudioTrackRef.current || "audio",
            { direction: "sendrecv" }
          );
          record.videoTransceiver = pc.addTransceiver(
            localVideoTrackRef.current || "video",
            { direction: "sendrecv" }
          );
        } else if (initiateIfImpolite && polite) {
          // Respaldo de seguridad: si el par impolite no envió oferta en 3.5s, el polite inicia la negociación
          record.fallbackOfferTimer = window.setTimeout(() => {
            record.fallbackOfferTimer = null;
            if (peersRef.current.get(remoteSocketId) !== record) return;
            if (
              !record.hasNegotiatedOnce &&
              !pc.remoteDescription &&
              pc.signalingState === "stable" &&
              pc.getTransceivers().length === 0
            ) {
              record.audioTransceiver = pc.addTransceiver(
                localAudioTrackRef.current || "audio",
                { direction: "sendrecv" }
              );
              record.videoTransceiver = pc.addTransceiver(
                localVideoTrackRef.current || "video",
                { direction: "sendrecv" }
              );
            }
          }, 3500);
        }

        return record;
      })();

      peerCreationInFlightRef.current.set(remoteSocketId, createPromise);
      try {
        return await createPromise;
      } finally {
        if (peerCreationInFlightRef.current.get(remoteSocketId) === createPromise) {
          peerCreationInFlightRef.current.delete(remoteSocketId);
        }
      }
    },
    [resolveIceServers, sendOfferForPeer, syncRemotePeersSnapshot]
  );

  // Registra handlers de señalización WebRTC en el cliente Socket.IO activo
  useEffect(() => {
    if (!realtimeClient || !roomId) return;

    const handleOffer = async (payload: WebRtcOfferEvent) => {
      if (!mountedRef.current || !payload?.from || !payload?.offer) return;
      if (payload.roomId && payload.roomId !== roomIdRef.current) return;

      const record = await ensurePeerConnection(payload.from, false);
      if (!record || record.pc.signalingState === "closed") return;

      if (record.fallbackOfferTimer !== null) {
        window.clearTimeout(record.fallbackOfferTimer);
        record.fallbackOfferTimer = null;
      }

      const pc = record.pc;

      try {
        const readyForOffer =
          !record.makingOffer &&
          (pc.signalingState === "stable" || record.isSettingRemoteAnswerPending);
        const offerCollision = !readyForOffer;

        record.ignoreOffer = !record.polite && offerCollision;
        if (record.ignoreOffer) {
          return;
        }

        if (offerCollision) {
          await pc.setLocalDescription({ type: "rollback" });
        }

        await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
        record.hasNegotiatedOnce = true;

        // Configura transceivers recibidos como sendrecv y adjunta pistas locales activas antes de responder
        for (const transceiver of pc.getTransceivers()) {
          const kind =
            transceiver.receiver.track?.kind || transceiver.sender.track?.kind;
          if (
            transceiver.direction === "recvonly" ||
            transceiver.direction === "inactive"
          ) {
            transceiver.direction = "sendrecv";
          }
          if (kind === "audio") {
            record.audioTransceiver = transceiver;
            const localAudio = localAudioTrackRef.current;
            if (localAudio && transceiver.sender.track !== localAudio) {
              await transceiver.sender.replaceTrack(localAudio);
            }
          } else if (kind === "video") {
            record.videoTransceiver = transceiver;
            const localVideo = localVideoTrackRef.current;
            if (localVideo && transceiver.sender.track !== localVideo) {
              await transceiver.sender.replaceTrack(localVideo);
            }
          }
        }

        await flushPendingIceCandidates(record);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const activeRoom = roomIdRef.current;
        const activeClient = clientRef.current;
        if (activeRoom && activeClient && pc.localDescription) {
          activeClient.sendWebRtcAnswer({
            roomId: activeRoom,
            to: payload.from,
            answer: pc.localDescription.toJSON(),
          });
        }
      } catch {
        // Evita errores en consola si el par se desconectó durante el intercambio
      }
    };

    const handleAnswer = async (payload: WebRtcAnswerEvent) => {
      if (!mountedRef.current || !payload?.from || !payload?.answer) return;
      if (payload.roomId && payload.roomId !== roomIdRef.current) return;

      const record = peersRef.current.get(payload.from);
      if (!record || record.pc.signalingState !== "have-local-offer") return;

      try {
        record.isSettingRemoteAnswerPending = true;
        await record.pc.setRemoteDescription(
          new RTCSessionDescription(payload.answer)
        );
        record.hasNegotiatedOnce = true;
        await flushPendingIceCandidates(record);
      } catch {
        // Ignora respuestas obsoletas
      } finally {
        record.isSettingRemoteAnswerPending = false;
      }
    };

    const handleIceCandidate = async (payload: WebRtcIceCandidateEvent) => {
      if (!mountedRef.current || !payload?.from || !payload?.candidate) return;
      if (payload.roomId && payload.roomId !== roomIdRef.current) return;

      const record = await ensurePeerConnection(payload.from, false);
      if (!record || record.pc.signalingState === "closed") return;

      if (record.pc.remoteDescription && record.pc.remoteDescription.type) {
        try {
          await record.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch {
          if (!record.ignoreOffer) {
            // Candidato descartado por transición de estado ICE
          }
        }
      } else {
        record.pendingIceCandidates.push(payload.candidate);
      }
    };

    realtimeClient.setWebRtcHandlers({
      onOffer: (payload) => {
        void handleOffer(payload);
      },
      onAnswer: (payload) => {
        void handleAnswer(payload);
      },
      onIceCandidate: (payload) => {
        void handleIceCandidate(payload);
      },
    });

    return () => {
      realtimeClient.setWebRtcHandlers(null);
    };
  }, [realtimeClient, roomId, ensurePeerConnection, flushPendingIceCandidates]);

  // Reconcilia conexiones P2P cuando cambian los participantes conectados o el socket local tras reconexión
  useEffect(() => {
    if (!roomId || !localSocketId || !realtimeClient) {
      return;
    }

    // Si el socket reconectó con un nuevo socketId, reinicia las RTCPeerConnection manteniendo las pistas locales vivas
    if (
      lastLocalSocketIdRef.current &&
      lastLocalSocketIdRef.current !== localSocketId
    ) {
      closeAllPeers(true);
    }
    lastLocalSocketIdRef.current = localSocketId;

    const activeRemoteIds = new Set(
      remoteParticipants
        .map((p) => p.socketId)
        .filter((id) => Boolean(id) && id !== localSocketId)
    );

    // Cierra pares que salieron de la sala
    let removedAny = false;
    for (const existingSocketId of Array.from(peersRef.current.keys())) {
      if (!activeRemoteIds.has(existingSocketId)) {
        closeSinglePeer(existingSocketId, false);
        removedAny = true;
      }
    }
    if (removedAny) {
      syncRemotePeersSnapshot();
    }

    // Crea conexiones hacia pares nuevos
    for (const remoteSocketId of activeRemoteIds) {
      if (!peersRef.current.has(remoteSocketId)) {
        void ensurePeerConnection(remoteSocketId, true);
      }
    }
  }, [
    roomId,
    localSocketId,
    realtimeClient,
    remoteParticipants,
    closeAllPeers,
    closeSinglePeer,
    ensurePeerConnection,
    syncRemotePeersSnapshot,
  ]);

  const disableDeviceInternal = useCallback(
    async (kind: AvDeviceKind, announceText?: string) => {
      stopLocalTrack(kind);

      const nextDevices: RoomAvDevices = {
        ...devicesRef.current,
        [kind]: false,
      };
      devicesRef.current = nextDevices;
      if (mountedRef.current) {
        setDevices(nextDevices);
      }

      // Reemplaza la pista saliente por null en cada par sin renegociar ni cortar la llamada
      for (const record of peersRef.current.values()) {
        await syncPeerSendersWithLocalTracks(record);
      }

      const activeRoom = roomIdRef.current;
      const activeClient = clientRef.current;
      if (activeRoom && activeClient) {
        activeClient.sendAvStateChange(activeRoom, nextDevices);
      }

      if (announceText) {
        onAnnounceRef.current?.(announceText);
      }
    },
    [stopLocalTrack, syncPeerSendersWithLocalTracks]
  );

  const toggleDevice = useCallback(
    async (kind: AvDeviceKind) => {
      if (pendingRef.current[kind]) return;

      // Apagar dispositivo (corte real de pista hardware sin desconectar pares)
      if (devicesRef.current[kind]) {
        setMediaError(null);
        await disableDeviceInternal(
          kind,
          kind === "audio" ? "Micrófono silenciado." : "Cámara apagada."
        );
        return;
      }

      // Encender dispositivo solicitando únicamente la pista necesaria
      setMediaError(null);
      pendingRef.current = { ...pendingRef.current, [kind]: true };
      setPending({ ...pendingRef.current });
      setPendingNotice(getPendingPermissionCopy(kind));

      try {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== "function"
        ) {
          const err = new Error("MediaDevicesUnsupported");
          err.name = "MediaDevicesUnsupported";
          throw err;
        }

        let stream: MediaStream;
        if (kind === "audio") {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: "user",
              },
              audio: false,
            });
          } catch (videoErr) {
            const errName =
              videoErr && typeof videoErr === "object" && "name" in videoErr
                ? String((videoErr as { name?: unknown }).name || "")
                : "";
            if (errName === "OverconstrainedError") {
              stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false,
              });
            } else {
              throw videoErr;
            }
          }
        }

        // Si el usuario salió de la sala mientras esperaba el permiso, detiene las pistas inmediatamente
        if (!mountedRef.current || !roomIdRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const track =
          kind === "audio"
            ? stream.getAudioTracks()[0]
            : stream.getVideoTracks()[0];

        if (!track) {
          stream.getTracks().forEach((t) => t.stop());
          const err = new Error("NotFoundError");
          err.name = "NotFoundError";
          throw err;
        }

        // Limpia cualquier pista previa del mismo tipo
        stopLocalTrack(kind);

        if (kind === "audio") {
          localAudioTrackRef.current = track;
          setLocalAudioStream(new MediaStream([track]));
        } else {
          localVideoTrackRef.current = track;
          setLocalVideoStream(new MediaStream([track]));
        }

        track.onended = () => {
          const activeRef =
            kind === "audio" ? localAudioTrackRef : localVideoTrackRef;
          if (activeRef.current === track) {
            void disableDeviceInternal(
              kind,
              kind === "audio"
                ? "El micrófono se desconectó y fue silenciado."
                : "La cámara se desconectó y fue apagada."
            );
          }
        };

        const nextDevices: RoomAvDevices = {
          ...devicesRef.current,
          [kind]: true,
        };
        devicesRef.current = nextDevices;
        setDevices(nextDevices);

        // Adjunta la nueva pista a cada RTCPeerConnection existente vía replaceTrack
        for (const record of peersRef.current.values()) {
          await syncPeerSendersWithLocalTracks(record);
        }

        const activeRoom = roomIdRef.current;
        const activeClient = clientRef.current;
        if (activeRoom && activeClient) {
          activeClient.sendAvStateChange(activeRoom, nextDevices);
        }

        onAnnounceRef.current?.(
          kind === "audio" ? "Micrófono activado." : "Cámara activada."
        );
      } catch (err) {
        if (!mountedRef.current) return;
        setMediaError(mapMediaErrorToSpanishCopy(err, kind));
      } finally {
        pendingRef.current = { ...pendingRef.current, [kind]: false };
        if (mountedRef.current) {
          setPending({ ...pendingRef.current });
          if (pendingRef.current.audio) {
            setPendingNotice(getPendingPermissionCopy("audio"));
          } else if (pendingRef.current.video) {
            setPendingNotice(getPendingPermissionCopy("video"));
          } else {
            setPendingNotice(null);
          }
        }
      }
    },
    [disableDeviceInternal, stopLocalTrack, syncPeerSendersWithLocalTracks]
  );

  // Seguimiento de vida del componente
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Limpieza garantizada al desmontar o cambiar de sala
  useEffect(() => {
    return () => {
      stopLocalTrack("audio");
      stopLocalTrack("video");
      closeAllPeers(false);
    };
  }, [roomId, closeAllPeers, stopLocalTrack]);

  return {
    devices,
    devicesRef,
    pending,
    pendingNotice,
    mediaError,
    clearMediaError,
    localAudioStream,
    localVideoStream,
    remotePeers,
    toggleDevice,
    stopAllMediaAndConnections,
  };
}
