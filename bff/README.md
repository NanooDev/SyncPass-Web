# SyncPass BFF (Java 21 + Spring Boot + Gradle)

Backend-For-Frontend (BFF) REST desplegable en **AWS EC2** (Docker o systemd, puerto `8080`) detrás de **AWS API Gateway**. Valida tokens JWT firmados (`RS256` JWKS desde AWS Cognito / IdP OIDC), exige cabecera compartida opcional (`X-Api-Token` / `X-Gateway-Secret`) cuando se configura `API_GATEWAY_SECRET`, aplica RBAC con `@EnableMethodSecurity` y consulta/persiste datos en **Supabase PostgreSQL (`PostgREST`)**.

## Requisitos

- Java 21 (`openjdk-21`)
- Gradle Wrapper incluido (`./gradlew` / `.\gradlew.bat`)

## Comandos (desde `bff/`)

```powershell
.\gradlew.bat test jacocoTestReport --no-daemon --console=plain
.\gradlew.bat bootJar --no-daemon
docker build -t syncpass-bff .
```

## Endpoints Implementados

| Ruta | Método(s) | Seguridad / Roles | Descripción |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Público (`permitAll`) | Health check del servicio (`service`, `status`, `timestamp`). |
| `/api/users` | `GET` | `admin` | Lista cuentas desde Supabase (`usuario`). |
| `/api/talleres` | `GET`, `POST`, `PUT`, `DELETE` | Lectura autenticada; escritura `admin` / `coordinator` | CRUD de talleres territoriales (`evento_taller`). |
| `/api/asistencias` & `/api/asistencias/sync` | `GET`, `POST` | Autenticado (`volunteer`, `coordinator`, `admin`) | Consulta y sincronización por lotes (`registro_asistencia` + `sync_log`). |
| `/api/encuestas` | `GET`, `POST` | Autenticado | Registro y lectura de encuestas (`encuesta_valoracion`). |
| `/api/notificar` | `POST` | `admin` / `coordinator` | Envío de avisos push institucionales vía `ntfy.sh`. |

## Variables de Entorno

Definidas en `src/main/resources/application.yml`:
- `SUPABASE_URL`, `SUPABASE_JDBC_URL`, `SUPABASE_KEY`
- `AUTH0_ISSUER` (default User Pool `us-east-1_RlB8Ft9Z2`)
- `AUTH0_JWK_SET_URI`
- `AUTH0_AUDIENCE` (soporta `aud` y `client_id` de Cognito)
- `AUTH0_ROLES_CLAIM` (default `cognito:groups`)
- `API_GATEWAY_SECRET` (opcional para validar `X-Api-Token` / `X-Gateway-Secret`)
