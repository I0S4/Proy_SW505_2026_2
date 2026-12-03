# Contrato de API – Sistema de Autorización Sanitaria

Este documento define los endpoints que consume el frontend (`frontend/`) y que prueba la colección Postman (`tests/postman/`). Lo usan:

- **Integrante 2 (negocio y datos):** controladores de `AutorizacionSanitaria.Api` y servicios de `AutorizacionSanitaria.Negocio`.
- **Integrante 3 (infraestructura, seguridad y documentos):** autenticación JWT, roles, `/health`, documentos en MinIO y bitácora.

La fuente de verdad de los tipos es [`frontend/src/api/types.ts`](../frontend/src/api/types.ts) y la de las rutas es [`frontend/src/api/services.ts`](../frontend/src/api/services.ts). Si un endpoint cambia, se actualizan esos dos archivos y este documento en el mismo PR.

La API simulada [`frontend/src/mocks/server.ts`](../frontend/src/mocks/server.ts) implementa todo el contrato con las reglas del flujo. Sirve de referencia ejecutable: si hay dudas sobre el comportamiento esperado, se puede consultar ahí o probarlo con `npm run api:mock`.

## 1. Convenciones

| Tema | Regla |
|---|---|
| Prefijo | Todas las rutas empiezan con `/api` (Nginx envía `/api/` a la API). En las tablas se omite el prefijo. |
| Formato | JSON en **camelCase** (opción por defecto de System.Text.Json). |
| Enumeraciones | Se serializan como **texto**, no como número: registrar `JsonStringEnumConverter`. Ejemplo: `"estado": "EnRevisionAdmisibilidad"`. |
| Fechas | ISO 8601. Fechas sin hora como `yyyy-MM-dd` (`DateOnly`); fechas con hora en UTC (`2026-12-02T15:30:00Z`). |
| Autenticación | `Authorization: Bearer <token>` en todas las rutas salvo `POST /auth/login`, `GET /health` y `GET /publico/*`. |
| Roles (claim `role`) | `Titular`, `MesaPartes`, `Evaluador`, `Inspector`, `Autoridad`, `Administrador`. Exactamente con esa escritura. |
| Errores | `ProblemDetails` (RFC 7807) con `title` y `detail` en español, aptos para mostrar al usuario (RNF-23). Validaciones: 400 con `errors` por campo. Nunca trazas ni mensajes de excepción. |
| Códigos | 200 con cuerpo · 204 sin cuerpo · 400 datos no válidos · 401 sin sesión o token vencido · 403 rol no autorizado · 404 no existe · 409 regla de negocio o estado no permite la operación · 413 archivo grande · 423 cuenta bloqueada |
| Multipart | Las operaciones con archivos usan `multipart/form-data` con un campo `datos` (texto con el JSON de la petición) y uno o más campos `archivos`. Cuando hay metadatos por archivo, `archivos[i]` corresponde a `datos.documentos[i]`. En ASP.NET: `[FromForm] string datos, [FromForm] List<IFormFile> archivos`. |

Ejemplo de error:

```json
{ "title": "No se puede aprobar: hay observaciones pendientes (RF-30).", "detail": "No se puede aprobar: hay observaciones pendientes (RF-30).", "status": 409 }
```

## 2. Endpoints

Columna **Roles**: `—` = público; `auth` = cualquier usuario autenticado.

### Seguridad (CUS-01, CUS-02)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| POST | `/auth/login` | — | `LoginRequest` → `LoginResponse` | 401 credenciales; **423** tras 5 intentos fallidos (RNF-02), bloqueo 15 min |
| POST | `/auth/registro` | — | `RegistroCuenta { nombre, email, password }` → `LoginResponse` | Registro público. La cuenta **siempre** nace con el rol `Titular` (cualquier campo `roles` se ignora). 409 correo ya registrado; 400 contraseña débil. Nginx lo limita como el login |
| POST | `/auth/logout` | auth | → 204 | Registra en bitácora |
| GET | `/auth/me` | auth | → `Usuario` | Al recargar la página |
| GET | `/usuarios?rol=` | internos | → `Usuario[]` | `rol` filtra usuarios activos (lista de evaluadores e inspectores) |
| POST | `/usuarios` | Administrador | `UsuarioCrear` → `Usuario` | 409 correo duplicado |
| PUT | `/usuarios/{id}` | Administrador | `UsuarioActualizar` → `Usuario` | El admin no puede quitarse su propio rol |
| POST | `/usuarios/{id}/desbloquear` | Administrador | → 204 | |

`LoginResponse = { token, expiraEn, usuario }`. El token dura `JWT_MINUTES`; el frontend además cierra la sesión tras 15 min de inactividad (RNF-03).

### M3 Catálogos (CUS-05)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| GET | `/catalogos/categorias` | auth | → `CategoriaEstablecimiento[]` | `maxDirecciones` limita las sedes |
| GET | `/catalogos/tipos-establecimiento` | auth | → `TipoEstablecimiento[]` | incluye `plazoVigenciaAnios` (RF-13) |
| PUT | `/catalogos/tipos-establecimiento/{id}` | Administrador | `{ plazoVigenciaAnios }` → `TipoEstablecimiento` | 1 a 10 años |
| GET | `/catalogos/tipos-solicitud` | auth | → `TipoSolicitud[]` | `codigo`: `INICIAL`, `RENOVACION`, `MODIFICACION` |
| GET | `/catalogos/especialidades` | auth | → `Especialidad[]` | Servicios que ofrece un establecimiento |
| GET | `/catalogos/requisitos?idTipoEst=&idTipoSolicitud=` | auth | → `Requisito[]` | Solo los del catálogo **vigente** (RF-08) |
| POST | `/catalogos/requisitos` | Administrador | `RequisitoGuardar` → `Requisito` | Crea nueva versión del catálogo |
| PUT | `/catalogos/requisitos/{id}` | Administrador | `RequisitoGuardar` → `Requisito` | **No** modifica en sitio: desactiva el anterior y crea uno nuevo con `versionCatalogo` mayor (RF-15) |
| DELETE | `/catalogos/requisitos/{id}` | Administrador | → 204 | Desactivación lógica |

### M1 Titular y establecimientos (CUS-03, CUS-04, CUS-18, CUS-24)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| GET | `/titulares/me` | Titular | → `Titular` | **404** si aún no se registró (el frontend lo usa para pedir el registro) |
| POST | `/titulares` | Titular | `TitularGuardar` → `Titular` | 409 si ya existe o RUC duplicado |
| PUT | `/titulares/me` | Titular | `TitularGuardar` → `Titular` | |
| POST | `/renipress/validar` | auth | `{ codigo }` → `ValidacionRenipress` | Si el servicio no responde: `valido:false, servicioNoDisponible:true` y **no** error (RNF-18) |
| GET | `/establecimientos?nombre=&ruc=&idTipoEst=&idCategoriaEst=&departamento=&estado=` | internos | → `Establecimiento[]` | RF-06 |
| GET | `/establecimientos/mios` | Titular | → `Establecimiento[]` | |
| GET | `/establecimientos/{id}` | auth | → `Establecimiento` | Titular solo los suyos (403) |
| POST | `/establecimientos` | Titular | `EstablecimientoGuardar` → `Establecimiento` | Valida RENIPRESS (CUS-24); sedes ≤ `maxDirecciones`; asigna `autoridadCompetente` por jurisdicción (RF-03) |
| POST | `/establecimientos/{id}/sedes` | Titular | `SedeGuardar` → `Sede` | |
| GET | `/establecimientos/{id}/cambios` | auth | → `CambioDatos[]` | RF-34 |
| POST | `/establecimientos/{id}/cambios` | Titular | `CambioDatosCrear` → `CambioDatos` | Guarda `valorAnterior` |
| GET | `/establecimientos/{id}/linea-tiempo` | auth | → `EventoLineaTiempo[]` | RF-35 |

### M2 Solicitudes y expedientes (CUS-06 a CUS-08, CUS-17, CUS-19, CUS-20)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| POST | `/solicitudes` | Titular | multipart `datos: SolicitudCrear` + `archivos[]` → `SolicitudCreada` | Ver reglas §3 |
| GET | `/solicitudes/mias` | Titular | → `ExpedienteResumen[]` | |
| GET | `/expedientes/bandeja?estado=&q=&soloVencidos=` | MesaPartes, Evaluador, Autoridad, Administrador | → `ExpedienteResumen[]` | El servidor filtra por rol (§3); ordena por `diasRestantes` |
| GET | `/expedientes/{id}` | auth | → `ExpedienteDetalle` | Titular solo los suyos |
| GET | `/expedientes/{id}/linea-tiempo` | auth | → `EventoLineaTiempo[]` | `titulo` ya legible ("Estado: En decisión") |
| POST | `/expedientes/{id}/recibir` | MesaPartes | → `ExpedienteDetalle` | Registrado → En revisión de admisibilidad |
| POST | `/expedientes/{id}/admisibilidad` | MesaPartes | `AdmisibilidadRequest` → `ExpedienteDetalle` | CUS-07 |
| POST | `/expedientes/{id}/asignar` | MesaPartes | `{ idEvaluador }` → `ExpedienteDetalle` | CUS-08 |
| POST | `/expedientes/{id}/evaluacion-documental` | Evaluador asignado | `EvaluacionDocumentalRequest` → `ExpedienteDetalle` | CUS-09 + CUS-12 |
| POST | `/expedientes/{id}/inspecciones` | Evaluador asignado | `ProgramarInspeccionRequest` → `Inspeccion` | CUS-10; genera la lista de verificación |
| POST | `/expedientes/{id}/informe-tecnico` | Evaluador asignado | `InformeTecnicoRequest` → `ExpedienteDetalle` | CUS-15 |
| POST | `/expedientes/{id}/decision` | Autoridad | multipart `datos: DecisionRequest` + `archivos[0]` (resolución PDF) → `ExpedienteDetalle` | CUS-16, RF-30 |

### M4 Documentos (RF-16 a RF-19)

| Método | Ruta | Roles | Respuesta | Notas |
|---|---|---|---|---|
| GET | `/documentos/{id}/descarga` | auth con acceso al expediente | `{ url, expiraEn }` | Enlace **firmado** `/api/archivos/{enlace}` que vence a los 5 minutos; el archivo se lee de MinIO. Registra `DESCARGAR` en bitácora (RNF-06) |
| GET | `/archivos/{enlace}` | — (el enlace firmado es la credencial) | archivo | 404 si el enlace venció o fue alterado |
| GET | `/documentos/{id}/versiones` | auth | `Documento[]` | Todas las versiones del mismo requisito, la más reciente primero |
| GET | `/documentos/alertas?dias=30` | auth | `AlertaDocumento[]` | Documentos vigentes que vencen en ≤ `dias` |

### M5 Inspecciones (CUS-10, CUS-11)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| GET | `/inspecciones/mias` | Inspector | → `Inspeccion[]` | |
| GET | `/inspecciones/{id}` | internos | → `Inspeccion` | Inspector solo las asignadas |
| POST | `/inspecciones/{id}/reprogramar` | Evaluador | `ReprogramarRequest` → `Inspeccion` | RF-21; también desde `NoRealizada` |
| POST | `/inspecciones/{id}/cancelar` | Evaluador | `{ motivo }` → `Inspeccion` | |
| POST | `/inspecciones/{id}/resultado` | Inspector asignado | multipart `datos: ResultadoInspeccionRequest` + `archivos[]` (acta y fotos) → `Inspeccion` | Todas las preguntas respondidas; al menos un archivo; si la conclusión no es `Conforme` exige hallazgos |
| POST | `/inspecciones/{id}/no-realizada` | Inspector asignado | `{ motivo }` → `Inspeccion` | CUS-11 3a |

La lista de verificación y los hallazgos se guardan en **MongoDB** (RNF-28); el `idItem` es un texto estable dentro de la inspección.

### M6 Observaciones (CUS-12 a CUS-14)

| Método | Ruta | Roles | Cuerpo → Respuesta | Notas |
|---|---|---|---|---|
| POST | `/observaciones/{id}/subsanacion` | Titular | multipart `datos: { comentario, reemplazaIdRequisito }` + `archivos[]` → `Observacion` | Si `reemplazaIdRequisito` viene, `archivos[0]` es una **nueva versión** del documento de ese requisito y la anterior se conserva (RF-17) |
| POST | `/observaciones/{id}/verificacion` | Evaluador asignado, Inspector | `VerificacionRequest` → `Observacion` | `Levantada` / `NoLevantada` |

`idObservacion` es texto (ObjectId de Mongo o código `OBS-0001`).

### M8 Autorizaciones (RF-32, RF-33)

| Método | Ruta | Roles | Respuesta |
|---|---|---|---|
| GET | `/autorizaciones/mias` | Titular | `Autorizacion[]` |
| GET | `/autorizaciones?estado=` | internos | `Autorizacion[]` |
| GET | `/autorizaciones/alertas?dias=90` | auth | `Autorizacion[]` (del titular, si el usuario es titular) |

`estado` se **calcula** al consultar: `SinEfecto` si fue reemplazada por una renovación; `Vencida` si pasó la fecha; `PorVencer` si faltan ≤ 90 días; si no, `Vigente`. `diasParaVencer` también se calcula.

### M9 Consulta pública (CUS-21) — sin token

| Método | Ruta | Respuesta | Notas |
|---|---|---|---|
| GET | `/publico/establecimientos?nombre=&ruc=&distrito=&numeroAutorizacion=` | `EstablecimientoPublico[]` | 400 sin criterios. Una fila por sede. **Solo** los campos de `EstablecimientoPublico` (RNF-10): el RUC sirve como filtro pero **no se devuelve**. Usar un DTO propio, nunca la entidad. |

### Transversales (CUS-22, CUS-23)

| Método | Ruta | Roles | Respuesta |
|---|---|---|---|
| GET | `/bitacora?usuario=&accion=&desde=&hasta=&pagina=&tamanoPagina=` | Administrador | `Pagina<RegistroBitacora>` (más reciente primero; máx. 100 por página) |
| GET | `/reportes/expedientes-por-estado?desde=&hasta=` | Autoridad, Administrador | `ConteoReporte[]` |
| GET | `/reportes/expedientes-por-jurisdiccion?desde=&hasta=` | Autoridad, Administrador | `ConteoReporte[]` (clave = autoridad competente) |
| GET | `/reportes/tiempos-atencion?desde=&hasta=` | Autoridad, Administrador | `TiempoAtencion[]` |
| GET | `/health` | — | `Healthy` (200). Revisa SQL Server y MongoDB (`Unhealthy`, 503, si falla una) y MinIO (`Degraded`, 200) |
| GET | `/metrics` | — (Nginx solo lo permite desde la red local/Docker) | Formato Prometheus: peticiones, códigos y tiempos por ruta; `as_solicitudes_registradas_total`, `as_errores_total`, `as_inicios_sesion_total` (RNF-08) |

## 3. Reglas de negocio que el frontend da por supuestas

### Estados del expediente (RF-10)

Cada transición agrega un `CambioEstado { estadoAnterior, estadoNuevo, fecha, usuario, motivo }` al historial y un registro `CAMBIAR_ESTADO` a la bitácora.

| Operación | Estado requerido | Estado resultante |
|---|---|---|
| Registrar solicitud | — | `Registrado` |
| Recibir | `Registrado` | `EnRevisionAdmisibilidad` |
| Admisibilidad = Admitido | `EnRevisionAdmisibilidad` | `Admitido` (levanta observaciones de admisibilidad) |
| Admisibilidad = Observado | `EnRevisionAdmisibilidad` | `Observado` (observaciones con origen `Admisibilidad`) |
| Asignar evaluador | `Admitido` | `EnEvaluacion` |
| Evaluación documental con observaciones | `EnEvaluacion` | `Observado` (origen `Documental`) |
| Evaluación documental sin observaciones | `EnEvaluacion` | sin cambio |
| Subsanar la última observación pendiente | `Observado` | `Subsanado`; o `EnRevisionAdmisibilidad` si todas eran de admisibilidad |
| Verificar = NoLevantada | cualquiera | `Observado` |
| Programar inspección | `EnEvaluacion`, `Subsanado`, `Inspeccionado`; sin observaciones abiertas ni otra inspección pendiente | `InspeccionProgramada` |
| Cancelar inspección | — | `EnEvaluacion` si estaba `InspeccionProgramada` |
| Resultado de inspección | inspección `Programada` o `Reprogramada` | `Inspeccionado`; luego `Observado` si hay hallazgos (CUS-11 6a) |
| Informe técnico | `Inspeccionado` o `Subsanado`; sin observaciones abiertas; ≥ 1 inspección `Realizada` | `EnDecision` |
| Decisión | `EnDecision` | `Aprobado` / `Denegado` |

Una observación está **abierta** mientras su estado no sea `Levantada`.

### Otras reglas

- **CUS-06 / RF-08:** se rechaza con 400 si falta un requisito obligatorio; el `detail` nombra los faltantes. Requisitos con `tieneVigencia` exigen `fechaVencimiento`. Formato según `Requisito.formatos` y tamaño ≤ 10 MB (RNF-12, RNF-13).
- **RF-15:** al registrar la solicitud se copian los requisitos vigentes al expediente (`ExpedienteDetalle.requisitos` y `versionCatalogo`).
- **Número de expediente:** `EXP-<año>-<6 dígitos>`, único.
- **Plazo:** `fechaVencimientoPlazo = fechaPresentacion + TipoSolicitud.plazoLegal` días; `diasRestantes` se calcula y es `null` en estados finales.
- **Una solicitud en trámite por sede:** 409 si la sede ya tiene un expediente que no está en estado final.
- **CUS-17 / RF-12:** la renovación exige `idAutorizacionAnterior` del mismo establecimiento; al aprobarse, la anterior pasa a `SinEfecto`.
- **RF-30:** no se aprueba (409) si hay observaciones abiertas o si un requisito obligatorio no tiene documento vigente o fue marcado no conforme y no se reemplazó. Denegar siempre está permitido.
- **CUS-16:** al aprobar se crea la autorización con `fechaVencimiento = hoy + plazoVigenciaAnios`, número `AS-<año>-<6 dígitos>` y el establecimiento pasa a `Autorizado`.
- **Bandeja por rol:** Mesa de partes ve `Registrado`, `EnRevisionAdmisibilidad`, `Admitido` y los `Observado` por admisibilidad; Evaluador, los asignados a él; Autoridad, `EnDecision`, `Aprobado` y `Denegado`; Administrador, todos.
- **Notificaciones (RF-40):** al registrar, admitir u observar, programar o reprogramar inspección, al no levantar una observación y al decidir. Si el SMTP falla, la operación **no** falla (RNF-18).
- **Privacidad entre titulares:** un titular solo ve sus propios establecimientos, expedientes, documentos y autorizaciones. Una cuenta recién registrada, sin datos de titular, recibe listas vacías.
- **Bitácora (RNF-06, RNF-07, RNF-11):** acciones usadas por el filtro del frontend: `LOGIN`, `LOGIN_FALLIDO`, `BLOQUEAR_CUENTA`, `LOGOUT`, `REGISTRO`, `CREAR`, `MODIFICAR`, `CAMBIAR_ESTADO`, `DESCARGAR`, `NOTIFICAR`, `SUBSANAR`, `VERIFICAR_SUBSANACION`, `VALIDAR_RENIPRESS`. El campo `detalle` no lleva DNI, nombres de representantes ni otros datos personales.

## 4. Datos semilla sugeridos

Para que la demostración se vea igual con el backend real, la semilla de la API puede replicar la del mock ([`frontend/src/mocks/db.ts`](../frontend/src/mocks/db.ts)): categorías I-3, I-4, II-1, II-E; tipos Centro médico, Policlínico, Clínica, Clínica especializada; tres tipos de solicitud; diez especialidades; seis requisitos por combinación. La colección Postman **no** depende de esa semilla: solo necesita el administrador inicial (`ADMIN_EMAIL` / `ADMIN_PASSWORD`) y al menos un tipo de establecimiento con requisitos obligatorios en formato PDF.

## 5. Cómo verificar el backend contra este contrato

```bash
# 1. Levantar el sistema (guía de despliegue) y luego:
cd tests/postman
# 2. Poner la contraseña real del administrador en docker.postman_environment.json
npx newman run AutorizacionSanitaria.postman_collection.json -e docker.postman_environment.json --working-dir . --insecure
```

`--insecure` acepta el certificado autofirmado local. Ver [`tests/postman/README.md`](../tests/postman/README.md).
