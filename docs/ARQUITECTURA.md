# Arquitectura del Sistema – SyncPass (`ARQUITECTURA.md`)

**Proyecto:** SyncPass – Sistema de Acreditación Digital para Vinculación Comunitaria (Duoc UC)  
**Ecosistema Multiplataforma:** App Móvil Nativa (**Android Kotlin + Jetpack Compose**) · Portal Web (**React + TypeScript + Atomic Design**) · Backend BFF (**Vercel Serverless + Spring Boot Java 21**) · Persistencia Cloud (**Supabase PostgreSQL**) · Identidad (**AWS Cognito PKCE**)

---

## 1. Nivel C1: Diagrama de Contexto del Sistema

```mermaid
flowchart TB
    subgraph "Actores de Vinculación Comunitaria (Duoc UC)"
        DOC["👨‍🏫 Docente / Coordinador"]
        VOL["📱 Estudiante Voluntario"]
        BEN["🙋 Vecino / Beneficiario"]
        ADM["🛡️ Administrador Institucional"]
    end

    SYNCPASS["🌐 Ecosistema SyncPass\n(Android Kotlin MVVM + React Web SPA + Backend REST)\nAcreditación QR, Geocerca GPS y Operación Offline-First"]

    COGNITO["🔐 Amazon Cognito\n(User Pool: us-east-1_RlB8Ft9Z2 · SPA Client: 3mj7vlbck4slvhijbfekga5ta3)\nOAuth2 / OIDC + PKCE S256 (4 roles RBAC)"]
    SUPABASE["🗄️ Supabase Cloud\nPostgreSQL 16 + Auth + PostgREST"]
    NTFY["🔔 Servicio Push ntfy.sh\nNotificaciones en tiempo real vía SSE / HTTP"]

    DOC -->|Planifica talleres, genera QR y exporta actas CSV| SYNCPASS
    VOL -->|Acredita asistencia con GPS/QR online u offline| SYNCPASS
    BEN -->|Presenta pase QR y responde encuesta| SYNCPASS
    ADM -->|Gestiona usuarios RBAC y audita métricas| SYNCPASS

    SYNCPASS -->|Login federado JWT RS256 PKCE| COGNITO
    SYNCPASS -->|Lectura/escritura y batch sync JSON| SUPABASE
    SYNCPASS -->|Publicación y suscripción SSE| NTFY
```

---

## 2. Nivel C2: Diagrama de Contenedores

```mermaid
flowchart TB
    USER["👥 Usuarios\n(Docente · Voluntario · Beneficiario · Admin)"]

    subgraph "Contenedores Cliente (Frontend)"
        ANDROID["📱 App Android Nativa\n(Kotlin 2.2 + Jetpack Compose + Material 3)\nOffline-First: AppDatabase en filesDir\n(RoomDatabaseContract v2) + Retrofit 3"]
        WEB["💻 Portal Web SPA\n(React 19 + TypeScript + Tailwind CSS v4 + Wouter)\nCola offline durable en localStorage"]
    end

    subgraph "Contenedores Backend & Gateway"
        VERCEL["☁️ API Serverless (Vercel Edge/Node)\n(/api/health, /api/auth/*, /api/talleres,\n/api/asistencias/sync, /api/encuestas, /api/usuarios)"]
        APIGW["🛡️ AWS API Gateway (HTTP API: 5xvspck6jb)\nEnrutamiento HTTPS + cabecera compartida X-Api-Token"]
        SPRING["☕ BFF Spring Boot (Java 21 · bff/)\nDocker / AWS EC2 (Puerto 8080)\nJWT RS256 JWKS + @EnableMethodSecurity"]
    end

    subgraph "Almacenamiento y Servicios Externos"
        DB["🐘 Base de Datos Supabase (PostgreSQL 16)\nTablas: usuario, evento_taller,\nregistro_asistencia, encuesta_valoracion, sync_log"]
        AUTH["🔐 AWS Cognito + Supabase Auth\n(Hosted UI PKCE S256 + Emisión JWT)"]
        PUSH["📣 Servidor ntfy.sh\n(Publicación Push + Suscripción SSE)"]
    end

    USER -->|Usa app nativa en terreno| ANDROID
    USER -->|Usa navegador desktop/móvil| WEB

    ANDROID -->|HTTPS JSON Bearer JWT| VERCEL
    ANDROID -->|HTTPS PKCE S256 / OIDC| AUTH
    ANDROID -->|JSON en Context.filesDir + CSV| ANDROID

    WEB -->|HTTPS JSON Bearer JWT| VERCEL
    WEB -->|OAuth2 PKCE S256| AUTH
    WEB -.->|Ruta alternativa AWS EC2| APIGW

    APIGW -->|Proxy HTTP + X-Api-Token| SPRING
    VERCEL -->|PostgREST API HTTPS + TLS| DB
    SPRING -->|PostgREST API HTTPS + TLS| DB
    VERCEL -->|POST aviso tópico SHA-256| PUSH
    SPRING -->|POST aviso tópico SHA-256| PUSH
    ANDROID -->|Escucha SSE en ForegroundService| PUSH
    WEB -->|Suscripción EventSource / Fetch| PUSH
```

---

## 3. Nivel C3: Diagramas de Componentes

### 3.1 Nivel C3: Aplicación Móvil Android (`SyncPass-Android` – Kotlin + MVVM + DIP)

> **Decisión arquitectónica verificable:** La inyección de dependencias en `:app` utiliza módulos manuales en `di/` (`object` + `by lazy`, ver `docs/adr/0002-manual-di-modules-over-hilt.md`) sin Hilt. La persistencia local utiliza el contrato `@Database`/`@Entity`/`@Dao` (`RoomDatabaseContract` v2) respaldado por almacenamiento JSON atómico en `Context.filesDir` (`AppDatabase(storageFile)` en `DatabaseModule.init(applicationContext)`), garantizando supervivencia real tras reinicio de la app sin KSP bajo AGP 9 (ver `docs/adr/0004-offline-first-room-contract-and-sync.md`).

```mermaid
flowchart TB
    subgraph "Capa de Presentación — UI (ui/*)"
        UI_AUTH["LoginScreen & HomeScreen\n(@Composable + Navigation Compose)"]
        UI_OPER["DocenteScreen, VoluntarioScreen,\nBeneficiarioScreen, AdminScreen"]
        VM["ViewModels (StateFlow<UiState>)\nLoginViewModel, HomeViewModel, DocenteViewModel,\nVoluntarioViewModel, BeneficiarioViewModel, AdminViewModel"]
    end

    subgraph "Capa de Dominio — Domain (domain/* · Sin dependencias de framework)"
        REPO_IF["«interface»\nSyncPassRepository"]
        MODELS["Modelos de Dominio Puros\nTallerEvento · AsistenciaRegistro · EncuestaSatisfaccion · UserRole"]
    end

    subgraph "Capa de Datos e Infraestructura — Data (data/*)"
        REPO_IMPL["SyncPassRepositoryImpl\n(Orquesta modo Offline-First y Batch Sync)"]
        AUTH_REPO["AuthRepository\n(Login/Registro JWT + respaldo offline IOException)"]
        LOCAL_DS["SyncPassLocalDataSourceImpl\n(Abstrae SyncPassDao)"]
        REMOTE_DS["SyncPassRemoteDataSourceImpl\n(Abstrae SyncPassApiService)"]
        APP_DB["AppDatabase : RoomDatabaseContract, SyncPassDao\n(JSON atómico en Context.filesDir + CopyOnWriteArrayList)"]
        RETROFIT["RetrofitClient & SyncPassApiService\n(Gson + OkHttp Interceptor SessionTokenHolder)"]
    end

    subgraph "Módulos Core, DI y Hardware Nativo (di/*, core/*)"
        DI_MOD["di/: NetworkModule · DatabaseModule · RepositoryModule\n(Singletons lazy sin Hilt)"]
        HW_GPS["LocationHardwareHelper\n(LocationManager + Haversine <= 150m)"]
        HW_CAM["QrCameraHardwareHelper + QrScannerView\n(CameraManager + parser/simulación UI QR)"]
        HW_FILE["ActaStorageHelper\n(Context.filesDir -> CSV UTF-8)"]
    end

    UI_AUTH --> VM
    UI_OPER --> VM
    UI_OPER --> HW_FILE
    VM --> REPO_IF
    VM --> AUTH_REPO
    VM --> MODELS
    VM --> HW_GPS
    VM --> HW_CAM

    DI_MOD -.->|Inyecta instancias lazy| VM
    DI_MOD -.->|Inicializa filesDir| APP_DB

    REPO_IMPL -.->|Implementa| REPO_IF
    REPO_IMPL --> LOCAL_DS
    REPO_IMPL --> REMOTE_DS
    LOCAL_DS --> APP_DB
    REMOTE_DS --> RETROFIT
```

### 3.2 Nivel C3: Aplicación Web (`SyncPass-Web` – React 19 + TypeScript + Atomic Design)

```mermaid
flowchart TB
    subgraph "Enrutamiento y Seguridad (Wouter)"
        ROUTER["App.tsx (Wouter Switch/Route)"]
        GUARD["RequireAuth.tsx\n(Guardia de rutas protegidas y RBAC)"]
    end

    subgraph "Capa Pages (src/pages/*)"
        P_HOME["HomePage.tsx\n(Portada, Credencial 3D dinámica y 4 Roles)"]
        P_LOGIN["LoginPage.tsx\n(Login/Registro real + AWS Cognito PKCE)"]
        P_DASH["DashboardPage.tsx\n(Docente / Voluntario / Beneficiario / Admin)"]
        P_USERS["UsersPage.tsx\n(Mantenedor de Equipo RBAC)"]
    end

    subgraph "Capa Components — ATOMIC DESIGN (src/components/*)"
        ATOM["Atoms: StatusBadge.tsx"]
        MOL["Molecules: MetricCard.tsx, UserCard.tsx"]
        ORG["Organisms: WorkshopSummaryBanner.tsx"]
        TPL["Templates: PageShell.tsx, Layout.tsx"]
    end

    subgraph "Capa Hooks & Contexts (src/hooks/*, src/contexts/*)"
        CTX["AuthProvider.tsx & auth-context.ts\n(Estado global de sesión + Cognito PKCE + JWT)"]
        HOOKS["useAuth.ts · useRoles.ts · useDocumentTitle.ts"]
    end

    subgraph "Capa Clients, Services & Utils (src/clients/*, src/services/*, src/utils/*)"
        API_CLIENT["api.ts\n(Clientes HTTP tipados Request/Response)"]
        QUEUE_SVC["offlineQueue.ts\n(Cola durable localStorage + sync parcial)"]
        NTFY_SVC["ntfy.ts\n(Push SSE SHA-256 + BFF)"]
        UTILS["formatters.ts\n(Validador RUT, quórum %, acta CSV)"]
    end

    ROUTER --> GUARD
    GUARD --> P_DASH
    GUARD --> P_USERS
    ROUTER --> P_HOME
    ROUTER --> P_LOGIN

    P_USERS --> TPL
    P_USERS --> MOL
    P_USERS --> ATOM
    P_DASH --> ORG
    P_DASH --> ATOM
    ORG --> MOL
    MOL --> ATOM

    P_DASH --> HOOKS
    P_HOME --> HOOKS
    P_LOGIN --> HOOKS
    P_USERS --> HOOKS
    HOOKS --> CTX

    P_DASH --> API_CLIENT
    P_DASH --> QUEUE_SVC
    P_DASH --> NTFY_SVC
    P_DASH --> UTILS
    P_LOGIN --> API_CLIENT
```

### 3.3 Nivel C3: Backend REST BFF (`bff/` – Java 21 + Spring Boot 3 + Spring Security)

```mermaid
flowchart TB
    GW["🌐 AWS API Gateway / Nginx Reverse Proxy"] --> SEC["🛡️ SecurityConfig & ApiGatewaySecretFilter\n(CORS whitelist + X-Api-Token / X-Gateway-Secret)"]
    SEC --> JWT["🔑 JwtDecoder + AudienceValidator (aud / client_id)\n+ RolesClaimConverter (cognito:groups -> ROLE_*)"]
    JWT --> CTRL_HEALTH["HealthController (GET /api/health · permitAll)"]
    JWT --> CTRL_RBAC["Controllers @PreAuthorize\nUserController · TallerController · AsistenciaController\nEncuestaController · NotificarController"]
    CTRL_RBAC --> SVC["SupabaseGatewayService (RestClient)\n-> PostgreSQL Supabase PostgREST"]
    CTRL_RBAC --> PUSH_OUT["RestClient -> ntfy.sh Push"]
```
