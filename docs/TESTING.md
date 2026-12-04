# Estrategia de Pruebas Unitarias y Cobertura (`TESTING.md`)

**Proyecto:** SyncPass (`SyncPass-Android` + `SyncPass-Web`)  
**Herramientas:** JUnit 4 + `kotlinx-coroutines-test` + **JaCoCo** (Android Kotlin) · **Vitest + React Testing Library + V8** (Web React TypeScript) · **JUnit 5 + MockMvc + JaCoCo** (BFF Spring Boot)

---

## 1. Pruebas Unitarias en Android (`app/src/test/java/com/example/kotlin_login/`)

Siguiendo la arquitectura en capas (**Inversión de Dependencias + Fakes + `MainDispatcherRule`**), las pruebas unitarias cubren ViewModels, Repositorio, DataSources, Persistencia Offline y Helpers de Hardware:

### Infraestructura de Test (`rules/` y `fakes/`)
* **`MainDispatcherRule.kt`:** Regla JUnit 4 (`TestWatcher`) que reemplaza `Dispatchers.Main` con `UnconfinedTestDispatcher` durante cada prueba para ejecutar `viewModelScope` en JVM pura.
* **`FakeSyncPassRepository.kt`:** Doble de prueba de la interfaz de dominio `SyncPassRepository` con bandera `shouldThrowError` para probar errores controlados sin acoplar ViewModels.
* **`FakeSyncPassLocalDataSource.kt`:** Doble en memoria de `SyncPassLocalDataSource`.
* **`FakeSyncPassRemoteDataSource.kt`:** Doble de `SyncPassRemoteDataSource` con simulación de DTOs y fallos HTTP/`IOException`.

### Casos de Prueba Implementados por Capa (`31` pruebas · `0` fallos · `0` omitidas)
1. **`VoluntarioViewModelTest.kt` (`4` pruebas):** Estado inicial, acreditación QR/Manual con geocerca GPS en modo Offline-First, sincronización explícita hacia backend y manejo de error controlado (`shouldThrowError = true`).
2. **`DocenteViewModelTest.kt` (`3` pruebas):** Creación de taller, carga inicial/actualización y estado de error controlado.
3. **`SyncPassRepositoryImplTest.kt` (`5` pruebas):** Transformación DTO $\rightarrow$ Entity $\rightarrow$ Dominio, respaldo offline ante falla HTTP y preservación de `sincronizado = false` si falla el batch sync.
4. **`AdminViewModelTest.kt`, `TallerRemoteRepositoryTest.kt`, `NtfySenderTest.kt`, `SessionPersistenceTest.kt`:** Métricas Admin, repositorios remotos, notificaciones push y persistencia/cierre de sesión JWT.
5. **`SyncPassUnitTests.kt` (`9` pruebas):** Helpers nativos (`LocationHardwareHelper` Haversine, `QrCameraHardwareHelper`, `ActaStorageHelper` CSV), `BeneficiarioViewModel`, `LoginViewModel`, `HomeViewModel`, `JwtDecoder`, módulos DI (`NetworkModule`, `DatabaseModule`, `RepositoryModule`) y prueba de **supervivencia de registros Offline en disco (`AppDatabase(storageFile)` JSON) tras recrear la instancia simulando reinicio**.

### Comando y Resultado Verificado (Android)
```powershell
.\gradlew.bat :app:testDebugUnitTest :app:jacocoTestReport :app:assembleDebug :app:bundleRelease --no-daemon --console=plain
```
* **Pruebas:** **31 / 31 superadas (`0` fallos, `0` omitidas)**.
* **Cobertura JaCoCo verificada:** **85.62% de instrucciones (`12142/14181`)**, **94.49% de líneas (`1732/1833`)**, **64.88% de ramas (`497/766`)** y **62.44% de complejidad WMC (`605/969`)** (`90/93` clases), superando ampliamente el mínimo exigido ($\ge 30\%$).
* **Reporte HTML JaCoCo:** `app/build/reports/jacoco/jacocoTestReport/html/index.html`

---

## 2. Pruebas Unitarias y de Seguridad en Web React + API (`SyncPass-Web`)

* **Framework Frontend / Vercel API:** Vitest + React Testing Library (`jsdom` + `@vitest-environment node` para `api/*.test.ts`) + `@vitest/coverage-v8`.
* **Resultado (`npm run cover`):** **18 archivos de prueba · 61 / 61 pruebas superadas (`100% passing`)**.
* **Cobertura medida V8:** **86.22% Statements**, **72.74% Branches**, **81.90% Functions** y **89.17% Lines**, con **100% de cobertura** en todos los componentes Atomic Design (`StatusBadge`, `MetricCard`, `WorkshopSummaryBanner`, `PageShell`, `UserCard`) y en `clients/api.ts` (`100%` líneas), `services/ntfy.ts` (`100%` líneas), `utils/formatters.ts` (`100%`), `HomePage` (`94.44%`), `AuthProvider` (`92.95%`), `LoginPage` (`90.90%`), `UsersPage` (`90.83%`), `offlineQueue.ts` (`90%`), `DashboardPage` (`84.89%`).
* **Seguridad RBAC y API Gateway (`api/security.test.ts` y `api/handlers.test.ts`):** Valida `401` sin token o con token alterado/expirado, `X-Api-Token` / `X-Gateway-Secret`, whitelist CORS, verificación `RS256` JWKS y `HS256`, normalización de rol `cliente -> attendee` y `403` RBAC por rol.
* **BFF Spring Boot (`bff/`):** **18 / 18 pruebas superadas** (`HealthController` público + RBAC + Supabase + Filtros), con **94.72% de instrucciones (`1830/1932`)**, **93.60% de líneas (`351/375`)**, **69.06% de ramas (`96/139`)**, **70.00% de complejidad WMC (`98/140`)** y **100% de clases (`19/19`)**.

### Comandos de Ejecución
```powershell
npm run lint
npm run build
npm run cover
cd bff; .\gradlew.bat test jacocoTestReport --no-daemon --console=plain
```
