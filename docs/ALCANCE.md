# Levantamiento Funcional y Alcance del Proyecto – SyncPass (`ALCANCE.md`)

**Proyecto:** SyncPass – Sistema de Acreditación Digital para Vinculación Comunitaria  
**Asignatura:** Desarrollo de Aplicaciones Móviles Nativas (Kotlin) & Full Stack II · Duoc UC  
**Integrantes:** Mariano Acevedo · Álvaro León  

---

## 1. Propósito y Problemática de Negocio

Las actividades territoriales de **Vinculación con el Medio de Duoc UC** (talleres de alfabetización digital, operativos comunitarios y charlas vecinales) suelen ejecutarse en sedes sociales o zonas con **conectividad móvil inestable o inexistente**.  
Históricamente, el control de asistencia en papel provocaba pérdida de registros, imposibilidad de verificar si la marcación ocurrió realmente en el recinto asignado, demoras en la consolidación de indicadores y falta de trazabilidad de la satisfacción vecinal.

**SyncPass** resuelve esta problemática mediante una arquitectura **Offline-First**:
1. Planificar talleres desde Web o Android sincronizados con **Supabase PostgreSQL**.
2. Acreditar beneficiarios en terreno mediante **código QR o identificador/RUT sintético**, validando la **geocerca GPS** (`LocationManager` en Android) y guardando en almacenamiento persistente local (`AppDatabase` en `Context.filesDir` con contrato `@Database` en Android y `localStorage` en Web).
3. Sincronizar lotes pendientes con un toque al recuperar cobertura (`/api/asistencias` y `/api/asistencias/sync` con auditoría en `sync_log`).
4. Capturar encuestas de valoración (1 a 5 estrellas) y exportar actas oficiales `.csv`.

---

## 2. Requerimientos Funcionales (RF)

| Código | Nombre del Requerimiento | Perfil Asociado | Descripción Detallada | Estado en MVP |
| :--- | :--- | :--- | :--- | :--- |
| **RF-01** | Autenticación Federada y RBAC | Todos los perfiles | Iniciar sesión mediante **AWS Cognito Hosted UI PKCE S256** (`us-east-1_RlB8Ft9Z2` / `3mj7vlbck4slvhijbfekga5ta3`) o credenciales (`/api/auth/login`), redirigiendo automáticamente según rol (`Docente`, `Voluntario`, `Beneficiario`, `Administrador`). | ✅ Implementado |
| **RF-02** | Mantenedor de Talleres Territoriales | Docente / Coordinador | Listar, crear, editar (Web) y eliminar talleres comunitarios indicando nombre, recinto vecinal, fecha/hora y cupos máximos, persistiendo en **Supabase (`/api/talleres`)** y respaldo local. | ✅ Implementado |
| **RF-03** | Generación de Pase QR | Docente / Beneficiario / Home | Generar y renderizar códigos QR por taller (`EVT-XXXX`), credencial dinámica de sesión (`HomePage`) y pase de beneficiario (`SYNCPASS-BENEFICIARIO-BEN-00101`). | ✅ Implementado |
| **RF-04** | Acreditación QR o Manual | Estudiante Voluntario | Procesar códigos QR (`QrCameraHardwareHelper` / `CameraManager` en Android y WebRTC `getUserMedia` + selector/input en Web) o ingresar identificadores sintéticos manualmente. | ✅ Implementado |
| **RF-05** | Validación de Geocerca GPS | Estudiante Voluntario | Obtener ubicación en Android vía `LocationManager`, calcular distancia Haversine frente al recinto y clasificar `valido` ($\le 150\text{ m}$) o `fuera_de_rango` ($> 150\text{ m}$). | ✅ Implementado |
| **RF-06** | Persistencia Local Offline-First | Voluntario / Beneficiario | Registrar asistencias y encuestas sin internet (`isOffline = true`), guardando de forma durable en disco (`AppDatabase` JSON en `Context.filesDir` bajo `RoomDatabaseContract` en Android; `localStorage` vía `offlineQueue.ts` en Web) con estado `Pendiente`. | ✅ Implementado |
| **RF-07** | Sincronización Explícita por Lotes | Estudiante Voluntario | Botón explícito **"Sincronizar Pendientes"** que envía registros locales hacia **Supabase PostgreSQL** (`/api/asistencias` + `sync_log`), actualiza el estado local a `Sincronizado` y limpia únicamente los ítems confirmados con HTTP 2xx. | ✅ Implementado |
| **RF-08** | Encuesta de Satisfacción e Impacto | Beneficiario Comunitario | Calificar el taller (1–5 estrellas), utilidad práctica (`Bajo` a `Excelente`) y comentarios hacia `/api/encuestas` (Supabase) con respaldo local offline en Android. | ✅ Implementado |
| **RF-09** | Exportación de Acta CSV | Docente / Coordinador | Generar y guardar archivo `.csv` con asistencias acreditadas en `Context.filesDir` (`ActaStorageHelper` en Android) o descarga UTF-8 en navegador (Web). | ✅ Implementado |
| **RF-10** | Gobernanza RBAC y Alertas Push | Administrador General | Administrar cuentas (`/api/usuarios`, ruta `/users` protegida por rol `admin`) y emitir notificaciones Push vía `ntfy.sh` (`/api/notificar` + SSE `NotificationService`). | ✅ Implementado |

---

## 3. Requerimientos No Funcionales (RNF)

| Código | Categoría | Especificación Técnica y Métrica Verificable |
| :--- | :--- | :--- |
| **RNF-01** | **Disponibilidad Offline-First** | Operación continua en terreno ante falta de cobertura, conservando asistencias/encuestas pendientes entre reinicios (`filesDir` JSON en Android; `localStorage` en Web). |
| **RNF-02** | **Arquitectura Limpia en Capas** | Android: `ui/` (`*Screen` + `ViewModel` `StateFlow`) $\rightarrow$ `domain/` (`SyncPassRepository`) $\leftarrow$ `data/` + `di/`. Web: `pages/` + `components/` (Atomic Design) + `hooks/` + `contexts/` + `clients/` + `services/` + Wouter + `RequireAuth`. |
| **RNF-03** | **Cobertura de Pruebas $\ge 30\%$** | Pruebas automatizadas JUnit 4 + JaCoCo (Android y Spring BFF) y Vitest + RTL + V8 (Web React/API), superando ampliamente el umbral mínimo del `30%`. |
| **RNF-04** | **Privacidad y Datos Sintéticos** | Uso exclusivo de identificadores ficticios/sintéticos (`BEN-00101`, `19.823.456-7` de prueba) en documentación y demos académicas. |
| **RNF-05** | **Integración de Hardware Nativo** | Android integra **3 APIs nativas** (superando el mínimo de 2): `android.location.LocationManager` (GPS + Haversine), `android.hardware.camera2.CameraManager` (sensor óptico QR) y `Context.filesDir` (`ActaStorageHelper` + persistencia local). |
| **RNF-06** | **Seguridad sin Secretos en Cliente** | Tráfico HTTPS TLS, cero `client_secret` / `SUPABASE_KEY` en clientes, rechazo `401`/`403` JWT + RBAC en servidor y ausencia de tokens ficticios en Web/endpoints productivos. |
| **RNF-07** | **Eficiencia de Recursos (`di/`)** | Singletons perezosos manuales (`object` + `by lazy` en `di/`, sin Hilt; ver `ADR-0002`) para `OkHttpClient`, `Retrofit`, `AppDatabase`, `SyncPassRepository` y `AuthRepository`. |

---

## 4. Casos de Uso Detallados

### CU-01: Acreditación en Terreno Modo Offline y Sincronización por Lotes
* **Actor Principal:** Estudiante Voluntario.
* **Flujo Principal:**
  1. En `VoluntarioScreen` (o `/dashboard` Web), el voluntario valida ubicación GPS con `LocationHardwareHelper` ($\le 150\text{ m} \rightarrow \text{Dentro de geocerca}$).
  2. Ante pérdida de red, activa **Modo Sin Conexión (Offline-First)**.
  3. Escanea/ingresa pase `SYNCPASS-BENEFICIARIO-BEN-00101`. `VoluntarioViewModel` normaliza con `QrCameraHardwareHelper` y llama a `repository.registrarAsistencia(..., isOffline = true)`.
  4. `AppDatabase` guarda `AsistenciaEntity(sincronizado = false)` en disco (`syncpass_offline_db.json` en `filesDir`), incrementando `pendingSyncCount`.
  5. Al recuperar señal, presiona **"Sincronizar Pendientes"**; `SyncPassRepositoryImpl` envía `POST /api/asistencias` (`POST /api/asistencias/sync` en Web) hacia **Supabase** (`registro_asistencia` + `sync_log`) y ejecuta `markAsistenciasSynced(ids)`.

### CU-02: Creación de Taller y Exportación de Acta CSV
* **Actor Principal:** Docente / Coordinador.
* **Flujo Principal:** Crea taller en `DocenteScreen` / `/dashboard`, genera QR (`EVT-XXXX`) y descarga el acta CSV mediante `ActaStorageHelper` / exportador Web.

### CU-03: Encuesta de Impacto Comunitario
* **Actor Principal:** Beneficiario Comunitario.
* **Flujo Principal:** Presenta su pase QR personal y envía calificación (1–5 estrellas), utilidad y comentarios a `AppDatabase` + `/api/encuestas`.

---

## 5. Diagrama de Secuencia (Offline-First $\rightarrow$ Batch Sync Supabase)

```mermaid
sequenceDiagram
    autonumber
    actor Vol as 🧑‍🎓 Voluntario
    participant UI as VoluntarioScreen<br/>(@Composable)
    participant VM as VoluntarioViewModel<br/>(StateFlow)
    participant HW as Location & QrCamera<br/>(Hardware Helpers)
    participant Repo as SyncPassRepositoryImpl<br/>(Domain/Data)
    participant Local as LocalDataSource<br/>(AppDatabase en filesDir)
    participant Remote as RemoteDataSource<br/>(Retrofit API)
    participant Supa as 🗄️ Supabase PostgreSQL<br/>(registro_asistencia + sync_log)

    Vol->>UI: Activa "Modo Offline" y acredita pase QR
    UI->>VM: onCodeScanned("SYNCPASS-BENEFICIARIO-BEN-00101")
    VM->>HW: procesarCodigoEscaneado() + evaluarGeocerca()
    HW-->>VM: QrParseResult(QR) + GpsReading(valido)
    VM->>Repo: registrarAsistencia(..., isOffline = true)
    Repo->>Local: saveAsistencia(AsistenciaEntity(sincronizado = false))
    Local-->>Repo: OK (Persistido en syncpass_offline_db.json)
    Repo-->>VM: AsistenciaRegistro(sincronizado = false)
    VM-->>UI: Actualiza VoluntarioUiState (pendingSyncCount++, "Pendiente")

    Note over Vol,Supa: El voluntario recupera señal y sincroniza explícitamente

    Vol->>UI: Click en "Sincronizar N Registro(s) Pendientes"
    UI->>VM: onSyncPendingClick()
    VM->>Repo: syncPendingAsistencias()
    Repo->>Local: getPendingAsistencias()
    Local-->>Repo: Lista con sincronizado = false
    Repo->>Remote: syncAsistencias(SyncAsistenciasRequestDto)
    Remote->>Supa: POST /api/asistencias (registro_asistencia + sync_log)
    Supa-->>Remote: HTTP 201 Created
    Remote-->>Repo: AsistenciasResponseDto(exito = true)
    Repo->>Local: markAsistenciasSynced(ids)
    Repo-->>VM: Cantidad sincronizada (N)
    VM-->>UI: VoluntarioUiState(pendingSyncCount = 0, "Sincronizado")
```
