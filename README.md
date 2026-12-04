# Frontend (`frontend`)

Interfaz web colaborativa construida con **React 18 + TypeScript + Vite + Tailwind CSS**, cumpliendo con **WCAG 2.2 Nivel AA** y arquitectura desacoplada.

> **Regla de Arquitectura:** El frontend **nunca** consulta Firestore directamente. Todos los datos son solicitados mediante peticiones HTTP al servicio `backend-api`.

---

## Características de Accesibilidad Base

- **Idioma declarado**: `<html lang="es">` en `index.html`.
- **Regiones Semánticas (Landmarks)**: `<header>`, `<nav aria-label="...">`, `<main id="contenido-principal">`, `<footer>`.
- **Enlace «Saltar al contenido principal»**: Primer elemento enfocable con `Tab` para omitir bloques repetitivos (WCAG 2.4.1).
- **Título Dinámico**: Actualización automática de `document.title` según la vista activa (WCAG 2.4.2).
- **Foco siempre visible**: Anillo `:focus-visible` de `3px` de alto contraste en todos los controles interactivos (WCAG 2.4.7 / 2.4.11).
- **Estados accesibles para Lectores de Pantalla**: Regiones `aria-live="polite"` y `role="alert"` para anunciar estados de carga, error y éxito del dato proveniente de Firestore (WCAG 4.1.3).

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
   - `VITE_REALTIME_URL`: URL pública del servicio `backend-realtime` en Render.

## Incremento Sprint 2 — Gestión de Perfil y Salas (US-04, US-05, US-06)

- **Perfil de usuario (`/perfil`):** Visualización y edición de datos personales (`US-04`) y eliminación de cuenta mediante modal de confirmación accesible con cierre por `Esc` y retorno de foco (`US-05`).
- **Panel de salas (`/dashboard`):** Listado de salas propias, creación de nuevas salas con ID único y botón «Copiar ID» con confirmación accesible mediante `aria-live="polite"` (`US-06`).
- **Estados de interfaz:** Implementados los estados de vacío, cargando, error y éxito cumpliendo criterios WCAG 2.2 AA.