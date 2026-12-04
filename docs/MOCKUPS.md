# Diseño UI/UX, Mockups y Matriz de Trazabilidad Visual (`MOCKUPS.md`)

**Proyecto:** SyncPass – Sistema de Acreditación Digital para Vinculación Comunitaria (Duoc UC)  
**Prototipo Interactivo Android Kotlin (Figma Wireframes HTML):** [`docs/mockups/syncpass-figma-mockups.html`](./mockups/syncpass-figma-mockups.html)  
**Prototipo Interactivo Web React (Atomic Design HTML):** [`docs/mockups/syncpass-web-mockups.html`](./mockups/syncpass-web-mockups.html)

---

## 1. Mockups UI/UX — Aplicación Móvil Nativa (`SyncPass-Android` · Jetpack Compose + M3)

La aplicación móvil implementa **6 pantallas principales y modales** en Jetpack Compose + Material Design 3, cada una desacoplada vía su `*ViewModel` y `StateFlow<*UiState>`:

1. **`LoginScreen.kt` + `LoginViewModel.kt` (`#00`):** Autenticación con credenciales (`/api/auth`), registro de cuenta, inicio federado OAuth2 PKCE con **AWS Cognito** (`us-east-1_RlB8Ft9Z2` / `3mj7vlbck4slvhijbfekga5ta3`) y respaldo offline controlado ante `IOException`.
2. **`HomeScreen.kt` + `HomeViewModel.kt` (`#0B`):** Decodificación del JWT (`JwtDecoder`), visualización de claims y accesos directos según el rol autenticado; activa la escucha push (`NotificationService`).
3. **`DocenteScreen.kt` + `DocenteViewModel.kt` (`#01`):** Mantenedor de talleres (Listar, Crear modal, Eliminar), pase QR (`QrCodeView`) y exportación de acta `.csv` en `Context.filesDir` (`ActaStorageHelper`).
4. **`VoluntarioScreen.kt` + `VoluntarioViewModel.kt` (`#02`):** Switch **Modo Offline**, botón **"Sincronizar N Pendientes"**, validación de geocerca GPS (`LocationManager` + Haversine $150\text{ m}$), verificación óptica (`CameraManager` + `QrScannerView`) y listado con estado `Listo` / `Pendiente`.
5. **`BeneficiarioScreen.kt` + `BeneficiarioViewModel.kt` (`#03`):** Pase digital QR (`SYNCPASS-BENEFICIARIO-BEN-00101`), ficha de actividad y encuesta (1–5 estrellas, utilidad práctica y comentario).
6. **`AdminScreen.kt` + `AdminViewModel.kt` (`#04`):** Métricas globales, directorio de cuentas (`/api/usuarios`) y envío de avisos push (`NtfySender` / `/api/notificar`).

### Matriz de Trazabilidad Visual Kotlin (Implementado vs. Backlog)

| Pantalla / Componente Kotlin | Estado Implementado en MVP (`app/src/main/`) | Pendiente en Backlog (Post-MVP) |
| :--- | :--- | :--- |
| **`LoginScreen` + `:cognito-auth`** | ✅ **Implementado:** Login/Registro API, OAuth2 PKCE AWS Cognito (`Custom Tabs` + AppAuth) y persistencia segura de sesión (`SessionPersistence`). | 🔄 **Backlog:** Biometría nativa (`BiometricPrompt`) y recuperación SMS directa in-app. |
| **`HomeScreen`** | ✅ **Implementado:** Hub JWT + despacho directo por rol (`AppNavHost`) + servicio push en primer plano (`NotificationService`). | 🔄 **Backlog:** Tarjeta QR animada con NFC/HCE. |
| **`DocenteScreen` + Modal + `ActaStorageHelper`** | ✅ **Implementado:** CRUD conectado a `/api/talleres` y caché local `AppDatabase`, pase QR (`QrCodeView`) y guardado real de archivo `.csv` en `Context.filesDir`. | 🔄 **Backlog:** Exportación en formato PDF institucional con firma gráfica y edición de talleres existente en móvil. |
| **`VoluntarioScreen` + `AppDatabase` + `LocationHardwareHelper` + `QrCameraHardwareHelper`** | ✅ **Implementado:** Persistencia local en disco (`syncpass_offline_db.json` bajo `RoomDatabaseContract`), geocerca GPS `LocationManager` (con permisos runtime y fallback controlado si el emulador no tiene fix), chequeo `CameraManager` + escáner UI (`QrScannerView`) y sincronización batch `POST /api/asistencias`. | 🔄 **Backlog:** Lectura óptica continua de cámara en vivo con **CameraX + ML Kit Barcode Scanning** y sincronización silenciosa automática en segundo plano con `WorkManager`. |
| **`BeneficiarioScreen`** | ✅ **Implementado:** Pase QR sintético y encuesta 1–5 estrellas con persistencia offline + `POST /api/encuestas`. | 🔄 **Backlog:** Descarga de certificado/diploma PDF de participación vecinal. |
| **`AdminScreen`** | ✅ **Implementado:** Indicadores desde Supabase (`/api/talleres`, `/api/usuarios`) y emisión de avisos push vía `ntfy.sh`. | 🔄 **Backlog:** Gestión completa de roles/altas desde móvil y gráficos históricos comparativos. |

---

## 2. Mockups UI/UX — Aplicación Web (`SyncPass-Web` · React 19 + TS + Atomic Design + Tailwind v4)

El portal web define **4 rutas con Wouter** (`/` pública, `/login` pública, `/dashboard` y `/users` protegidas con `RequireAuth`), estilizadas con **Tailwind CSS v4 + CSS Modules** y componentes **Atomic Design**:

* **Atoms:** `StatusBadge.tsx` (usado en `DashboardPage`, `UsersPage`, `MetricCard`, `WorkshopSummaryBanner`).
* **Molecules:** `MetricCard.tsx`, `UserCard.tsx`.
* **Organisms:** `WorkshopSummaryBanner.tsx` (en `DashboardPage`).
* **Templates:** `PageShell.tsx` (en `UsersPage`), `Layout.tsx` (navbar responsiva de 2 filas en `<640px`, sin desborde en `360px` ni `1280px`).

### Matriz de Trazabilidad Visual React Web (Implementado vs. Backlog)

| Ruta / Vista Web (`Wouter`) | Estado Implementado en MVP (`src/`) | Pendiente en Backlog (Post-MVP) |
| :--- | :--- | :--- |
| **`/` (`HomePage.tsx`)** | ✅ **Implementado:** Portada responsiva (`360px` y `1280px`), tarjeta QR dinámica sincronizada con usuario autenticado Cognito/BFF (`qrcode`), Web Audio Chime y tarjetas por rol. | 🔄 **Backlog:** Galería multimedia filtrable de operativos realizados por sede. |
| **`/login` (`LoginPage.tsx`)** | ✅ **Implementado:** Tabs `Iniciar sesión` / `Crear cuenta`, login obligatorio sin bypass, registro autoconfirmado (`api/auth.js`) y botón OAuth2 PKCE **AWS Cognito** (`SyncPass-SPA`). | 🔄 **Backlog:** Recuperación automática de contraseña con verificación OTP en pantalla. |
| **`/dashboard` (`DashboardPage.tsx`)** | ✅ **Implementado:** Protegido con `RequireAuth`, `StatusBadge` de nube en vivo, `WorkshopSummaryBanner` del taller enfocado, KPIs, 4 perfiles RBAC (`Docente` CRUD+QR+CSV, `Voluntario` cámara WebRTC + modo offline + cola durable `offlineQueue.ts` en `localStorage` + `POST /api/asistencias/sync`, `Beneficiario` credencial dinámica + encuesta, `Admin` avisos push `ntfy.ts`). | 🔄 **Backlog:** Detección óptica automática desde cámara WebRTC mediante `BarcodeDetector` nativo (hoy activa stream `getUserMedia` + selector/simulación QR e ingreso RUT manual), mapas de calor geográficos y exportación PDF institucional. |
| **`/users` (`UsersPage.tsx`)** | ✅ **Implementado:** Protegida por `RequireAuth roles={['admin']}`. Compuesta con Template `PageShell`, Molecules `MetricCard` y Atom `StatusBadge` conectados a `/api/usuarios` con alta, pausa/reactivación y baja en Supabase. | 🔄 **Backlog:** Carga masiva de nóminas de voluntarios desde Excel (`.xlsx`). |
