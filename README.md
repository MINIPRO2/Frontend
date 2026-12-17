# Frontend (`frontend`)

Interfaz web colaborativa construida con **React 18 + TypeScript + Vite + Tailwind CSS**, cumpliendo con **WCAG 2.2 Nivel AA** y arquitectura desacoplada (Sprints 0 a 4).

> **Regla de Arquitectura:** El frontend **nunca** consulta Firestore directamente. Todos los datos son solicitados mediante peticiones HTTP al servicio `backend-api` y la comunicación en tiempo real / señalización WebRTC opera contra `backend-realtime` (Socket.IO).

---

## Funcionalidades por Sprint

- **Sprint 0 (`TS-00`, `TS-04`)**: Base técnica conectada a Firestore vía API, estructura semántica HTML5, atajo «Saltar al contenido» y foco visible.
- **Sprint 1 (`TS-01`, `US-01`–`US-03`)**: Registro manual y con Google (con elección obligatoria de `username`), inicio y cierre de sesión con confirmación accesible.
- **Sprint 2 (`US-04`–`US-06`)**: Ver/editar perfil, eliminar cuenta con modal de advertencia y creación/visualización de salas propias.
- **Sprint 3 (`US-07`, `US-08`, `US-10`, `US-11`)**: Unirse a salas por ID o enlace directo, edición/eliminación exclusiva del anfitrión, chat en tiempo real con Socket.IO e historial paginado.
- **Sprint 4 (`TS-03`, `US-09`, `US-12`, `US-13`, `US-15`)**:
  - Cuadrícula responsiva «En vivo» (1 participante centrado `max-w-560px`, 2+ participantes en `auto-fit` 16:9 sin deformación) y panel de chat lateral (con pestañas accesibles `En vivo (N)` / `Chat` en móvil manteniendo ambos paneles montados).
  - Transmisión real de audio y video P2P con **WebRTC (`RTCPeerConnection` + negociación perfecta + transceivers `sendrecv` + `replaceTrack`)** sobre señalización **Socket.IO** y servidores **STUN/TURN** obtenidos desde `/api/ice-servers`.
  - Controles de micrófono y cámara con estados reales (`aria-pressed`, `aria-busy`), manejo claro de permisos denegados o sin dispositivo sin interrumpir el chat, corte inmediato al salir y sincronización instantánea incluso para llegadas tardías.
  - Control accesible para bajar o silenciar el audio de los demás participantes y botón «Permitir sonido» ante bloqueo de autoplay.

---

## Características de Accesibilidad (WCAG 2.2 Nivel AA)

- **Idioma declarado**: `<html lang="es">` en `index.html`.
- **Regiones Semánticas (Landmarks)**: `<header>`, `<nav aria-label="...">`, `<main id="contenido-principal">`, `<footer>`.
- **Enlace «Saltar al contenido»**: Primer elemento enfocable con `Tab` (WCAG 2.4.1).
- **Título Dinámico**: Actualización automática de `document.title` según la vista y sala activa (WCAG 2.4.2).
- **Foco visible global**: `outline: 3px solid #FACC15; outline-offset: 3px` en `:focus-visible` (WCAG 2.4.7 / 2.4.11).
- **Tarjetas y controles AV accesibles**: Cada tarjeta de participante `<li>` anuncia `Video de {nombre}, micrófono {activo/silenciado}, cámara {activa/apagada}`; el audio remoto usa un elemento `<audio>` separado de `<video muted autoPlay playsInline>`.
- **Anuncios en tiempo real (`aria-live="polite"`)**: Entradas, salidas, cambios de micrófono/cámara y mensajes de chat sin mover el foco.
- **Modales y pestañas operables por teclado**: Pestañas móviles con `role="tablist"` y flechas/`Home`/`End`; modales (incluyendo «Cerrar sesión») con foco inicial, trampa de foco y retorno al cerrar con `Escape`.

---

## Ejecución en Desarrollo

1. Copiar variables de entorno:
   ```bash
   cp .env.example .env
   ```
2. Instalar dependencias y levantar servidor Vite:
   ```bash
   npm install
   npm run dev
   ```
3. Abrir `http://localhost:5173`.

---

## Despliegue en Vercel

1. Importar el repositorio de GitHub en **Vercel**.
2. Configurar **Root Directory**: `frontend`.
3. Añadir las variables de entorno:
   - `VITE_API_URL`: URL pública del servicio `backend-api` en Render (ej. `https://studyroom-backend-api.onrender.com`).
   - `VITE_REALTIME_URL`: URL pública del servicio `backend-realtime` en Render (ej. `https://studyroom-backend-realtime.onrender.com`).
   - Variables de configuración pública de Firebase (`VITE_FIREBASE_*`).
