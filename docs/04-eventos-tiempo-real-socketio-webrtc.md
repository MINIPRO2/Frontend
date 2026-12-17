# 4. Documentación de Eventos en Tiempo Real (Socket.IO y WebRTC — Sprint 4)

Especificación técnica actualizada del servicio `backend-realtime` (**Node.js + TypeScript + Socket.IO**) para mensajería síncrona (`TS-02`, `US-10`, `US-11`) y señalización **WebRTC P2P nativa (`RTCPeerConnection`)** con servidores **STUN/TURN** configurados mediante variables de entorno (`TS-03`, `US-09`, `US-12`, `US-13`).

---

## 1. Conexión, Autenticación e Infraestructura ICE

- **URL del Servidor Realtime:** definida en `VITE_REALTIME_URL` (puerto `4001` en local / servicio Docker en Render).
- **Autenticación en Handshake (TS-02):**
  ```ts
  const socket = io(VITE_REALTIME_URL, {
    auth: {
      token: firebaseIdToken, // Verificado con Firebase Admin SDK en el servidor
    },
  });
  ```
- **Configuración ICE autenticada (`TS-03`):**
  - `GET /api/ice-servers` (disponible en `backend-realtime` y en `backend-api` con documentación Swagger `/api-docs`), protegido con `Authorization: Bearer <token>`.
  - Lee `STUN_URL` / `STUN_SERVER_URL`, `TURN_URL` / `TURN_SERVER_URL`, `TURN_USERNAME` y `TURN_CREDENTIAL` desde variables de entorno (nunca hardcodeadas).
  - También se entrega `iceServers` en el `ack` de `join-room`.

---

## 2. Diagrama de Conexión de Participantes (WebRTC Mesh P2P)

```mermaid
flowchart LR
  subgraph Sala["Sala de Estudio (roomId)"]
    P1["Participante 1 (Wi-Fi)"]
    P2["Participante 2 (Datos móviles)"]
    P3["Participante 3 (Red universitaria)"]
  end

  RT["backend-realtime\n(Socket.IO Signaling + Estado AV en memoria)"]
  ICE["Servidores STUN / TURN\n(Variables de entorno)"]

  P1 <-->|"join-room, webrtc:offer/answer/ice-candidate, room:av-state-change"| RT
  P2 <-->|"join-room, webrtc:offer/answer/ice-candidate, room:av-state-change"| RT
  P3 <-->|"join-room, webrtc:offer/answer/ice-candidate, room:av-state-change"| RT

  P1 <-->|"Audio/Video P2P (SRTP) vía STUN/TURN"| P2
  P2 <-->|"Audio/Video P2P (SRTP) vía STUN/TURN"| P3
  P1 <-->|"Audio/Video P2P (SRTP) vía STUN/TURN"| P3

  P1 -. "Candidatos ICE" .-> ICE
  P2 -. "Candidatos ICE" .-> ICE
  P3 -. "Candidatos ICE" .-> ICE
```

---

## 3. Catálogo de Eventos de Sala, Presencia y Estado AV (`US-09`, `US-13`)

| Evento | Dirección | Payload | Descripción |
| :--- | :---: | :--- | :--- |
| `join-room` *(alias `room:join`)* | Cliente $\rightarrow$ Servidor | `{ roomId, displayName?, role?, devices? }` | Suscribe el socket a `roomId`, inicializa su estado AV en memoria `{ userId, socketId, username, name, avatar, role, devices: { audio: false, video: false } }` y responde con la lista de participantes + sus estados AV actuales (llegada tardía) e `iceServers`. |
| `room:participants` | Servidor $\rightarrow$ Sala | `{ roomId, participants: RoomParticipant[] }` | Lista sincronizada en tiempo real de todos los participantes conectados en `roomId` con su estado de micrófono y cámara. |
| `room:user-joined` | Servidor $\rightarrow$ Sala | `{ roomId, socketId, userId, username, name, avatar, role, devices, joinedAt }` | Notifica a los demás participantes el ingreso para iniciar negociación P2P y anunciar por `aria-live="polite"`. |
| `leave-room` / `disconnect` | Cliente $\rightarrow$ Servidor | `{ roomId }` | Retira al participante del estado en memoria de la sala, emite `room:user-left` y actualiza `room:participants`. |
| `room:user-left` | Servidor $\rightarrow$ Sala | `{ roomId, socketId, userId, displayName, leftAt }` | Indica a los demás cerrar la `RTCPeerConnection` y retirar al usuario de la cuadrícula. |
| `room:av-state-change` | Cliente $\rightarrow$ Servidor $\rightarrow$ Sala | `{ roomId?, audio: boolean, video: boolean }` | Actualiza el estado AV en memoria de la sala y lo difunde al resto de participantes al instante. |

---

## 4. Catálogo de Señalización WebRTC (`TS-03`, `US-12`)

El servidor retransmite ofertas, respuestas y candidatos ICE validando que emisor y destinatario compartan la misma sala, **sin almacenar medios**.

| Evento | Dirección | Payload | Descripción |
| :--- | :---: | :--- | :--- |
| `webrtc:offer` | Par A $\rightarrow$ Servidor $\rightarrow$ Par B | `{ roomId?, to, offer }` $\rightarrow$ `{ from, fromUserId, roomId, offer }` | Envía oferta SDP mediante negociación perfecta (*Perfect Negotiation*) y transceivers `sendrecv` pre-asignados para evitar caídas al prender/apagar micrófono o cámara. |
| `webrtc:answer` | Par B $\rightarrow$ Servidor $\rightarrow$ Par A | `{ roomId?, to, answer }` $\rightarrow$ `{ from, fromUserId, roomId, answer }` | Envía respuesta SDP al par iniciador. |
| `webrtc:ice-candidate` | Par A $\leftrightarrow$ Servidor $\leftrightarrow$ Par B | `{ roomId?, to, candidate }` $\rightarrow$ `{ from, fromUserId, roomId, candidate }` | Intercambia candidatos ICE (STUN/TURN) para establecer conexión P2P directa o mediante relay TURN. |

---

## 5. Catálogo de Eventos de Chat y Ciclo de Vida de Sala (`US-07`, `US-10`, `US-11`)

| Evento | Dirección | Payload | Descripción |
| :--- | :---: | :--- | :--- |
| `chat:message` | Cliente $\rightarrow$ Servidor $\rightarrow$ Sala | `{ roomId, content, senderName? }` | Persiste en Cloud Firestore (`messages`) y difunde exclusivamente en `roomId`. |
| `chat:typing` | Cliente $\rightarrow$ Servidor $\rightarrow$ Sala | `{ roomId, isTyping }` | Indicador «escribiendo…» aislado por sala. |
| `room:pin-message` / `room:pinned-updated` | Cliente $\rightarrow$ Servidor $\rightarrow$ Sala | `{ roomId, message }` | Fija o desfija un mensaje destacado en la sala. |
| `room:updated` / `room:deleted` | Servidor $\rightarrow$ Sala | `{ roomId, name/message }` | Sincroniza edición o eliminación de sala ejecutada por el anfitrión desde `backend-api`. |
