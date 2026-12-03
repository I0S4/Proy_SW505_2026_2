# Backend – negocio y datos (Integrante 2)

API en ASP.NET Core (.NET 10) con EF Core sobre SQL Server y las listas de verificación en MongoDB.
Cumple `docs/contrato-api.md` y `frontend/src/api/types.ts`.

## Cómo ejecutarlo

Necesita el SDK de .NET 10, SQL Server y MongoDB (puerto 27017).

```powershell
dotnet run --project src/AutorizacionSanitaria.Api
```

Al iniciar crea la base, aplica la migración y carga los datos de ejemplo. Escucha en `http://localhost:8080`.
Luego, en otra ventana y dentro de `frontend/`: `npm ci` y `npm run dev`.

Cuentas de ejemplo (clave `Demo123!`): `admin@`, `mesa@`, `evaluador@`, `inspector@`, `autoridad@salud.gob.pe` y `titular@demo.pe`.

| Variable | Para qué sirve |
|---|---|
| `ConnectionStrings__Sql`, `ConnectionStrings__Mongo`, `Mongo__Base` | Bases de datos |
| `JWT_KEY`, `JWT_MINUTES` | Sesiones |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Primer administrador |
| `Semilla__Demo` | `true` carga los datos de ejemplo. Debe ser `false` en producción |
| `Documentos__Carpeta` | Carpeta de los archivos |

## Pruebas

```powershell
dotnet test --collect:"XPlat Code Coverage"
```

Postman (con la API encendida), desde `tests/postman`:

```powershell
npx newman run AutorizacionSanitaria.postman_collection.json -e mock.postman_environment.json --working-dir .
```

## Proyectos

| Proyecto | Contenido |
|---|---|
| Dominio | Entidades, estados e interfaces. No depende de nada |
| Negocio | Servicios y reglas (M1 a M9) |
| Datos | EF Core, migración, repositorios y MongoDB |
| Integracion | RENIPRESS por HTTP y correo SMTP, con reintentos |
| Documentos | MinIO, carpeta local y enlaces firmados |
| Api | Controladores, errores, sesión, observabilidad y tarea diaria de vencimientos |
| RenipressMock | API RENIPRESS simulada (contenedor `renipress-mock`) |

Pruebas: `tests/AutorizacionSanitaria.Negocio.Tests` (reglas y servicios) y `tests/AutorizacionSanitaria.Infraestructura.Tests` (adaptadores de Integración y Documentos).

## Patrones de diseño

| Patrón | Dónde | Para qué |
|---|---|---|
| State, Factory y Flyweight | `Dominio/Estados` | Cada estado del expediente permite solo sus operaciones (RF-10) |
| Strategy y Factory | `Negocio/Patrones/Procedimientos.cs` | Inicial, renovación y modificación (RF-12) |
| Chain of Responsibility | `Negocio/Patrones/Jurisdiccion.cs` | Elegir la autoridad competente (RF-03) |
| Builder | `Negocio/Patrones/ListaVerificacion.cs` | Armar la lista de verificación (RF-22) |
| Specification | `Negocio/Patrones/EspecificacionBandeja.cs` | Qué expedientes ve cada rol (RF-36) |
| Observer | `Negocio/Comun/Confirmador.cs` | Bitácora y avisos después de cada operación |
| Repository y Unit of Work | `Datos` | Separar el negocio de las bases de datos |
| Adapter y Decorator | `Integracion`, `Documentos` | RENIPRESS con reintentos, correo y archivos (RNF-18) |

## Adaptadores de Integración y Documentos

Cada interfaz tiene dos implementaciones. La API elige según la configuración, así que sin Docker se puede desarrollar con las versiones en memoria:

| Interfaz | Con la configuración del despliegue | Sin ella (desarrollo) | Variable que la activa |
|---|---|---|---|
| `IServicioRenipress` | `RenipressHttp` → contenedor `renipress-mock` (`src/RenipressMock`) | `RenipressSimulado` | `Renipress__Url` |
| `INotificador` | `NotificadorSmtp` → Mailpit | `NotificadorRegistro` (log) | `Smtp__Host` |
| `IAlmacenArchivos` | `AlmacenMinio` (bucket privado) | `AlmacenLocal` (carpeta) | `Minio__Endpoint` |

Los dos primeros van envueltos en decoradores con reintentos (RNF-18). Las descargas usan enlaces firmados por la API que vencen a los 5 minutos (`EnlacesFirmados`).

La seguridad usa el `PasswordHasher` de ASP.NET Core Identity (hash con sal, RNF-01) y JWT. No se usó el resto de Identity (sus tablas y su `UserManager`) para no duplicar el modelo de usuarios con roles que ya tenía el dominio.

## Observabilidad (`Api/Observabilidad.cs`)

- **Logs:** JSON con Serilog en el despliegue (texto legible en desarrollo), con el `RequestId` que asigna Nginx. Un log por petición sin parámetros de búsqueda (RNF-11).
- **`/api/health`:** revisa SQL Server y MongoDB (`Unhealthy` si fallan) y el almacén de documentos (`Degraded`).
- **`/api/metrics`:** Prometheus. Peticiones, códigos y tiempos por ruta; solicitudes registradas, errores por código e inicios de sesión (RNF-08).

## Registro público de cuentas

`POST /api/auth/registro` permite que cualquier persona cree su cuenta y entre directamente. La cuenta **siempre** se crea con el rol Titular: los roles internos solo los asigna el administrador (CUS-02).

## Decisiones por confirmar con el equipo

- Los plazos se cuentan en días calendario, como dice el contrato. Un comentario de `types.ts` dice hábiles.
- No se crearon las tablas del Modelo Físico que ningún requisito usa: Equipamiento, Sancion, Medida_seguridad, Catalogo_infraccion, Catalogo_equipo_medico, ProfesionalxEstablecimiento, Inspector y RequisitoxTipo.
- El cambio de director conserva la colegiatura anterior, porque el formulario solo pide el nombre.
- Los hallazgos originales están en el acta (MongoDB); su seguimiento, en SQL Server.
