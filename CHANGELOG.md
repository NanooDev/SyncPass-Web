# Changelog — SyncPass Web (`NanooDev/SyncPass-Web`)

Todos los cambios relevantes del portal web (**React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Wouter**), la API serverless (`/api/*`) y el BFF Spring Boot (`bff/`) se documentan en este archivo siguiendo el formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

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
