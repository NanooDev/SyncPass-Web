# Changelog — SyncPass Web (`NanooDev/SyncPass-Web`)

Todos los cambios relevantes del portal web (**React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Wouter**), la API serverless (`/api/*`) y el BFF Spring Boot (`bff/`) se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

---

## [1.4.3] — 2026-12-03 *(Pulido Mobile 360px & Credencial Dinámica por Usuario)*

### Frontend UI Responsive y Credencial
- **Ajustes responsive en móvil (`Layout.module.css`, `HomePage.module.css`, `DashboardPage.tsx` / `.module.css`):**
  - Navbar `Sync Pass` sin quiebre de línea (`white-space: nowrap`) y enlaces desplazables sin comprimir controles.
  - Voluntario: `flexWrap` + `minWidth: 0` en el formulario de acreditación por RUT para evitar que el botón `Registrar` sobresalga del borde en pantallas de `360px`, y `Activar Cámara` alineado sin cortes forzados.
  - Admin: badge `SSE En Vivo` en una línea (`white-space: nowrap`), `padding` fluido con `clamp(...)` y grilla `minmax(min(100%, 220px), 1fr)` para alinear al `100%` los 3 campos de notificación (`Destinatario`, `Título`, `Cuerpo`).
  - Beneficiario / Docente: grillas con `minmax(min(100%, ...), 1fr)` y botones de valoración flexibles en encuesta.
- **Credencial dinámica en portada y panel (`HomePage.tsx`, `DashboardPage.tsx`, `useRoles.ts`):** La credencial QR ya no muestra fijo `"Mariano Acevedo"` ni `"UID: 2988-SYNCPASS"`: ante visitantes públicos muestra `Participante Demo · BEN-00101` (`DEMO-SYNCPASS`, `VISTA PREVIA QR`), y al iniciar sesión muestra el nombre real, iniciales, rol activo y UID derivado de la cuenta autenticada.
- **Verificación:** `npm run lint` (`0` warnings/errors), `vite build` OK y `npm run cover` **18/18 archivos · 61/61 tests** (`86.15%` Stmts / `89.15%` Líneas).

---

## [1.4.2] — 2026-12-03 *(Nuevo App Client SPA Público sin Secreto en AWS Cognito)*

### Autenticación Web y Móvil
- **Migración a Cognito Public Client PKCE (`src/config/auth.ts`, `api/_lib/auth.js`, `README.md`):** Se actualizó el `COGNITO_CLIENT_ID` por defecto de `2988naivr3qfmjhhm35k5lubvd` al nuevo App Client `SyncPass-SPA` (`3mj7vlbck4slvhijbfekga5ta3`) sin `client_secret`, compatible con OAuth2 + PKCE tanto en Vercel SPA como en Android (`com.example.kotlinlogin://cognito/callback`).

---

## [1.4.1] — 2026-12-03 *(Fix Registro Auto-Confirmado & Visibilidad Errores Cognito)*

### Autenticación y Flujo de Entrada Web
- **Registro sin bloqueo por correo ni redirección `localhost:3000` (`api/auth.js`):** `handleRegister` utiliza primero Supabase Admin API (`POST /auth/v1/admin/users` con `email_confirm: true`) para confirmar la cuenta al instante y emitir sesión JWT inmediata tanto para Web como para Android, manteniendo fallback a `/auth/v1/signup?redirect_to=<origen>/login` solo si `SUPABASE_KEY` no tiene permisos de administrador.
- **Fin de redirecciones silenciosas (`RequireAuth.tsx`, `HomePage.tsx`, `AuthProvider.tsx`, `cognito-pkce.ts`, `LoginPage.tsx`):**
  - `RequireAuth` dirige la acción principal a `/login` (correo/clave o creación de cuenta) evitando forzar Cognito al pulsar "Abrir Panel de Sede".
  - `cognito-pkce.ts` y `AuthProvider.tsx` capturan y muestran diagnósticos claros ante `invalid_client_secret`, `?error=` OAuth y retornos hash de Supabase (`confirmed=1`), visible tanto en `HomePage` como en `LoginPage`.
- **Verificación:** `oxlint` (`0` warnings/errors), `vite build` OK y `npm run cover` **61/61 tests** (`86%` Stmts / `89.09%` Líneas).

---

## [1.4.0] — 2026-12-02 *(Revalidación Final `Fullstack 2 01-12` + Auditoría Codex/OpenCode)*

### Mobile-First Real, Roles `cliente`/`administrador` y Endurecimiento JSON
- **CSS Mobile-First real (`@media (min-width: ...)`):** refactorizadas todas las hojas modulares (`HomePage.module.css`, `DashboardPage.module.css`, `Layout.module.css`, `LoginPage.module.css`) para partir desde vista móvil base (`< 480px`) y escalar progresivamente hacia tablet y desktop (`481px`, `641px`, `769px`, `961px`), eliminando media queries `@media (max-width: ...)` y mejorando contraste en `.secondaryBtn` claro y `white-space: nowrap` en `.passCardPill`.
- **Roles `cliente` y `administrador` unificados en BFF y Vercel:** `RolesClaimConverter.java` y `api/_lib/auth.js` (`normalizeRoles`) mapean explícitamente `"administrador" -> "admin"` y `"cliente" / "beneficiario" / "vecino" -> "attendee"`.
- **Resiliencia HTTP `400` en `/api/auth`:** JSON malformado enviado como string devuelve `HTTP 400` legible en lugar de `HTTP 500`.
- **Tests y WMC finales:** `npm run cover` en **59/59 tests (`85.90%` Stmts / `88.94%` Líneas / WMC estático `1283` en 36 archivos `src`+`api`)** y **Spring BFF 17/17 tests (`94.66%` Inst / `93.51%` Líneas / `69.57%` WMC `96/138`)**.

---

## [1.3.0] — 2026-12-01 *(Cierre Fullstack 2 01-12)*

### Seguridad API Gateway + Spring Security & Mobile-First
- **Capa adicional de secreto API Gateway (`X-Api-Token` / `X-Gateway-Secret`):** implementado `ApiGatewaySecretFilter` en `bff/` (`gateway.secret: ${API_GATEWAY_SECRET:}`) y `validateGatewaySecret()` en `api/_lib/auth.js` + `api/auth.js` con comparación constante (`MessageDigest.isEqual` / `crypto.timingSafeEqual`), manteniendo validación JWS/JWKS real en Spring Security y Vercel.
- **Responsividad Mobile-First CSS:** ajuste en `DashboardPage.module.css` (`projectGrid`, `radarStationsGrid`) y `HomePage.module.css` (`featureGrid`) usando `minmax(min(100%, ...), 1fr)` para eliminar desbordamientos horizontales en teléfonos de `320px–375px`.
- **Nuevos tests de seguridad:** `ApiGatewaySecretFilterTest.java` (`17/17` tests BFF, `94.61%` instrucciones, `93.41%` líneas, `69.4%` complejidad ciclomática/WMC) y caso `API_GATEWAY_SECRET` en `api/security.test.ts` (`58/58` tests Web/API, `85.86%` stmts, `88.91%` líneas).

---

## [1.2.0] — 2026-12-01

### Plan de Alineación con Rúbrica y Clases Recientes
- Alinear scripts npm con la convención de cobertura de clases (`npm run cover` / `npm run coverage`).
- Sincronizar documentación raíz (`README.md`, `CHANGELOG.md`, `docs/TESTING.md`) con el estado real de pruebas, arquitectura y flujos implementados.

### Agregado
- Scripts `"cover"` y `"coverage"` en `package.json` (`vitest run --coverage` con `@vitest/coverage-v8`).
- `CHANGELOG.md` en la raíz del proyecto para trazabilidad continua de hitos y auditorías IA.

### Actualizado
- `README.md` y `docs/TESTING.md` actualizados con métricas reales de cobertura (>85% en frontend/API y >93% en BFF Java) y reemplazo de referencias obsoletas a atajos de demo sin credenciales.

---

## [1.1.0] — 2026-12-01 *(Commits `fa3f120`, `f55142b`, `4fe0605`)*

### Seguridad y Autenticación Real (`fa3f120`, `f55142b`)
- Eliminación de credenciales sensibles del bundle frontend (`VITE_COGNITO_CLIENT_SECRET`) migrando Cognito a **Authorization Code + PKCE S256** sin secretos expuestos en cliente.
- Verificación criptográfica JWT (`RS256` JWKS de Cognito/Auth0 y `HS256` en servidor), control de acceso **RBAC** por endpoint/método y **CORS por lista blanca** en `api/_lib/auth.js`.
- Eliminación de sesiones locales ficticias y atajos sin contraseña en `AuthProvider.tsx` y `LoginPage.tsx`: el registro (`/api/auth/register` -> `/api/usuarios`) e inicio de sesión (`/api/auth/login`) exigen respuestas reales del backend y devuelven errores HTTP legibles con causa exacta (400/401/403/409/500) y timeouts explícitos.
- Alineación del BFF Spring Boot (`bff/`) con conversión de roles Cognito/Auth0, validación de audiencia y endpoints conectados a `SupabaseGatewayService` (`@PreAuthorize`).

### Offline-First y Atomic Design (`fa3f120`, `f55142b`)
- Cola offline persistente en `localStorage` (`src/services/offlineQueue.ts`) integrada con `DashboardPage.tsx` y envío real por lotes a `/api/asistencias/sync`.
- Jerarquía completa **Atomic Design**: `atoms/StatusBadge.tsx`, `molecules/MetricCard.tsx`, `molecules/user-card/UserCard.tsx`, `organisms/WorkshopSummaryBanner.tsx`, `templates/PageShell.tsx` y `layout/Layout.tsx` (con cambio de tema Claro/Oscuro persistido en `localStorage`).

### Calidad y Testing >= 85% (`4fe0605`)
- Ampliación de la suite **Vitest + React Testing Library + Node API** a **57 pruebas en 18 archivos** alcanzando **85.79% Statements / 88.82% Lines**.
- Pruebas Spring Boot `MockMvc` + JaCoCo en `bff/` alcanzando **94.37% Instrucciones / 93.02% Líneas**.
- Validación de flujos E2E completos por rol en navegador headless Chromium (`Home`, `Login/Registro`, `Docente`, `Voluntario` offline+sync, `Beneficiario` QR+encuesta, `Admin` `/users`+push).

---

## [1.0.0] — 2026-10-30

### Base Inicial SyncPass Web
- Migración limpia e independiente respecto a `proyecto-react-fs2`, incorporando identidad visual Duoc UC (**Vinculación con el Medio**).
- Configuración de enrutamiento SPA con **Wouter** (`/`, `/login`, `/dashboard`, `/users`), `RequireAuth`, reescritura SPA en `vercel.json` y esquema DDL PostgreSQL (`docs/syncpass-ddl.sql`).
