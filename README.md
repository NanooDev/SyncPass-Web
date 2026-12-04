# SyncPass Web — Sistema de Gestión y Acreditación Comunitaria

> **Asignatura:** Desarrollo Fullstack / Vinculación con el Medio (Duoc UC)  
> **Integrantes (Dupla de Trabajo):**  
> - Mariano Acevedo ([@NanooDev](https://github.com/NanooDev) · `marianoacevedo1809@gmail.com`)  
> - Álvaro León (`alv.leon@duocuc.cl`)  
> **Versión:** 1.0.0

---

## 1. Descripción del Proyecto

**SyncPass Web** es el portal de administración, monitoreo y acreditación territorial del ecosistema **SyncPass**. Diseñado especialmente para iniciativas de **Vinculación con el Medio de Duoc UC**, permite coordinar talleres, operativos comunitarios y encuestas de satisfacción en juntas de vecinos, colegios y sedes sociales con soporte para operaciones sin conexión a internet (**Offline-First**).

---

## 2. Documentación del Proyecto (`docs/` y Raíz)

Toda la documentación técnica, arquitectura C4 y bitácoras de desarrollo se encuentran versionadas en el repositorio:

- [**`CHANGELOG.md`**](./CHANGELOG.md): Registro cronológico de versiones, correcciones de seguridad y avances del proyecto.
- [**`AGENT.md`**](./AGENT.md): Directrices de ingeniería IA y decisiones técnicas auditadas.
- [**`docs/ARQUITECTURA.md`**](./docs/ARQUITECTURA.md): Diagramas C4 (C1 Contexto, C2 Contenedores, C3 Componentes React + Atomic Design).
- [**`docs/ALCANCE.md`**](./docs/ALCANCE.md): Requerimientos Funcionales (RF), No Funcionales (RNF) y Casos de Uso.
- [**`docs/MOCKUPS.md`**](./docs/MOCKUPS.md): Vistas Web/Móvil y matriz de trazabilidad visual (MVP vs. Backlog).
- [**`docs/TESTING.md`**](./docs/TESTING.md): Estrategia de pruebas unitarias, seguridad RBAC y cobertura >= 85%.
- [**`docs/CASO-SYNCPASS.md`**](./docs/CASO-SYNCPASS.md): Especificación del caso territorial Duoc UC, problemática y modelo de solución.
- [**`docs/BITACORA-REQUERIMIENTOS.md`**](./docs/BITACORA-REQUERIMIENTOS.md): Registro cronológico de requerimientos y decisiones técnicas.
- [**`docs/03-GUIA-AWS-COGNITO.md`**](./docs/03-GUIA-AWS-COGNITO.md): Guía de configuración y resolución del flujo OAuth PKCE S256.
- [**`docs/04-PLAN-DE-TRABAJO.md`**](./docs/04-PLAN-DE-TRABAJO.md): Estado de las fases del proyecto y checklist de entrega.
- [**`docs/09_api_gateway_health_login_registro.md`**](./docs/09_api_gateway_health_login_registro.md): Contratos API `/api/*`, health, login y registro.
- [**`docs/syncpass-ddl.sql`**](./docs/syncpass-ddl.sql): Esquema relacional PostgreSQL para Supabase (9 tablas).
- [**`docs/07_guia_colaboracion_dupla_git.md`**](./docs/07_guia_colaboracion_dupla_git.md): Guía de colaboración en dupla y comandos de autoría Git para Mariano y Álvaro.

---

## 3. Stack Tecnológico

- **Frontend Core:** [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Empaquetador y Dev Server:** [Vite 8](https://vitejs.dev/)
- **Enrutamiento SPA:** [Wouter](https://github.com/molefrog/wouter) (Enrutador ultraliviano y declarativo)
- **Estilos:** [Tailwind CSS v4](https://tailwindcss.com/) + CSS Modules con Variables Semánticas
- **Autenticación Cloud:** [AWS Cognito](https://aws.amazon.com/cognito/) (User Pool + Hosted UI con PKCE RFC 7636) + Fallback Local / Auth0
- **Calidad de Código y Pruebas:** [Oxlint](https://oxc.rs/) (Linter de alta velocidad) y [Vitest](https://vitest.dev/) con React Testing Library

---

## 4. Matriz de Roles y Permisos (RBAC)

El sistema implementa un control de acceso basado en roles con 4 perfiles diferenciados:

| Rol | Slug | Pantallas / Capacidades |
|---|---|---|
| **Docente / Coordinador** | `coordinator` | Creación de talleres, monitoreo de cupos en tiempo real, generación de códigos QR de asistencia y descarga de reportes PDF. |
| **Estudiante Voluntario** | `volunteer` | Modo Acreditación en terreno, registro manual por RUT o escaneo de pase QR, indicador de sincronización offline con la nube. |
| **Beneficiario Comunitario** | `attendee` | Consulta de talleres inscritos, pase digital QR personal y encuesta inmediata de satisfacción (escala 1-5 estrellas). |
| **Administrador** | `admin` | Vista ejecutiva de impacto territorial, gestión de usuarios (`/users`) y asignación de roles. |

---

## ☁️ 5. Configuración de AWS Cognito

- **Región:** `us-east-1` (N. Virginia)
- **User Pool ID:** `us-east-1_RlB8Ft9Z2`
- **App Client ID:** `3mj7vlbck4slvhijbfekga5ta3`
- **Dominio Hosted UI:** `https://us-east-1rlb8ft9z2.auth.us-east-1.amazoncognito.com`
- **Flujo de Autenticación:** Authorization Code Grant con PKCE (S256)
- **URL de Retorno (Web):** `https://sync-pass-web-rho.vercel.app/` y `http://localhost:5173/`

---

## 6. Puesta en Marcha Local

### Prerrequisitos:
- Node.js >= 18.x
- npm >= 9.x

### Instalación y Ejecución:
```bash
# 1. Instalar dependencias
npm install

# 2. Iniciar servidor de desarrollo
npm run dev
```

La aplicación se abrirá en `http://localhost:5173/`.

### Comandos de Calidad:
```bash
npm run dev        # Inicia Vite en modo desarrollo con endpoints /api/* locales
npm run build      # Compila TypeScript y genera el bundle optimizado para producción en dist/
npm run preview    # Previsualiza la compilación de producción localmente
npm test           # Ejecuta las 59 pruebas unitarias y de API con Vitest
npm run cover      # Ejecuta Vitest con reporte de cobertura V8 (85.90% statements y 88.94% lines)
npm run lint       # Analiza el código con Oxlint (0 errores, 0 warnings)
```

---

## 7. Estructura de Directorios

```text
syncpass-web/
├── api/                    # Serverless Functions Vercel (/api/auth, /api/talleres, /api/asistencias, etc.)
├── bff/                    # Backend Spring Boot 3 (Java 21) con OAuth2 Resource Server y RBAC
├── docs/                   # Documentación C4, alcance, mockups, DDL SQL y estrategia testing
├── public/                 # Archivos estáticos y favicons
├── src/
│   ├── assets/             # Recursos gráficos e imágenes
│   ├── clients/            # Clientes HTTP tipados (BFF / APIs)
│   ├── components/         # Atomic Design: atoms, molecules, organisms, templates, layout, require-auth
│   ├── config/             # Configuración Cognito PKCE y constantes de roles
│   ├── contexts/           # Proveedores de estado global (AuthProvider, auth-context)
│   ├── hooks/              # Custom React Hooks (useAuth, useRoles, useDocumentTitle)
│   ├── pages/              # Páginas ruteadas con Wouter (home, login, dashboard, users)
│   ├── services/           # Cola offline durable (localStorage) y cliente push ntfy
│   ├── utils/              # Validadores de RUT, quórum y exportación CSV
│   ├── App.tsx             # Enrutador principal de la aplicación
│   ├── main.tsx            # Punto de entrada y montaje en el DOM
│   └── index.css           # Tailwind CSS v4 y variables semánticas modo claro/oscuro
├── CHANGELOG.md            # Bitácora histórica Keep a Changelog
├── AGENT.md                # Directrices de ingeniería y auditoría de decisiones IA
├── README.md               # Este documento
└── package.json            # Metadatos del proyecto y dependencias
```

---

## 8. Flujo de Autenticación y Demostración

1. Accede a `/login` para **iniciar sesión** o **crear cuenta nueva** contra `/api/auth/login` y `/api/auth/register` (Supabase PostgreSQL) con emisión real de JWT y control RBAC.
2. También puedes autenticarte vía **AWS Cognito Hosted UI (OAuth2 + PKCE S256)**.
3. Una vez autenticado, el portal enruta a `/dashboard` (y `/users` para administradores) adaptando la vista según el rol:
   - **Docente (`coordinator`):** Creación de talleres, monitoreo de quórum, QR de evento y exportación CSV.
   - **Voluntario (`volunteer`):** Acreditación en terreno con modo Offline-First persistente y sincronización batch.
   - **Beneficiario (`attendee`):** Pase digital QR personal y encuesta de satisfacción (1 a 5 estrellas).
   - **Administrador (`admin`):** Métricas globales, gestión de usuarios/roles en `/users` y alertas Push (`ntfy`).
