# Frontend – Sistema de Autorización Sanitaria

Capa de **Presentación** (capa 1 de la arquitectura): React 19 + TypeScript con Vite. Responsable: Integrante 1 (frontend y pruebas integrales).

## Ejecutar

Requisito: Node.js 22 o superior.

```bash
cd frontend
npm install
```

| Comando | Para qué |
|---|---|
| `npm run dev:mock` | **Sin backend.** Usa la API simulada en el navegador. Cuentas de prueba en la pantalla de login (contraseña `Demo123!`) |
| `npm run api:mock` + `npm run dev` | API simulada por HTTP en `:8080` y frontend real contra ella (igual que con el backend) |
| `npm run dev` | Contra la API ASP.NET Core en `http://localhost:8080` (cambiar con `VITE_API_PROXY`) |
| `npm test` | Pruebas unitarias y del flujo completo (Vitest) |
| `npm run typecheck` | Verificación de tipos |
| `npm run build` | Compilación de producción en `dist/` |

En Docker, el contenedor `web` se construye con el `Dockerfile` de esta carpeta y el Nginx de entrada envía `/api` a la API (ver guía de despliegue).

Variables (`.env.example`): `VITE_USE_MOCKS`, `VITE_IDLE_MINUTES` (15, RNF-03), `VITE_MAX_FILE_MB` (10, RNF-12).

## Estructura

```
src/
  api/           contrato con la API: types.ts (DTO), services.ts (endpoints), client.ts (JWT, errores)
  auth/          sesión, expiración por inactividad (RNF-03) y rutas por rol (RNF-04)
  domain/        reglas de presentación: roles y menú, estados, validaciones (RUC, archivos), formatos
  components/    plantilla (Layout) y componentes comunes (ui.tsx, LineaTiempo)
  pages/         una carpeta por módulo
  mocks/         API simulada: db.ts (semilla) y server.ts (reglas del flujo)
scripts/api-mock.mjs   expone la API simulada por HTTP para Postman
```

El contrato completo con el backend está en [`docs/contrato-api.md`](../docs/contrato-api.md).

## Pantallas por fase del plan

| Fase | Pantalla | Ruta | Caso de uso |
|---|---|---|---|
| F0 | Inicio de sesión | `/login` | CUS-01 |
| F0 | Plantilla con menú por rol, panel de inicio con alertas | `/inicio` | RF-19, RF-33, RF-36 |
| F0 | Usuarios y roles | `/admin/usuarios` | CUS-02 |
| F1 | Datos del titular | `/titular` | CUS-03 |
| F1 | Registrar establecimiento y sedes, validar RENIPRESS | `/establecimientos/nuevo` | CUS-04, CUS-24 |
| F1 | Mis establecimientos, detalle, búsqueda | `/establecimientos/…` | RF-02 a RF-06 |
| F1 | Catálogo de requisitos y vigencias | `/admin/catalogo` | CUS-05 |
| F1 | Nueva solicitud en 3 pasos (y renovación) | `/solicitudes/nueva` | CUS-06, CUS-17 |
| F1 | Bandeja de mesa de partes: recibir, admisibilidad, asignar | `/bandeja`, `/expedientes/:id` | CUS-07, CUS-08, CUS-20 |
| F2 | Evaluación documental y observaciones | `/expedientes/:id` | CUS-09, CUS-12 |
| F2 | Programar, reprogramar y cancelar inspección | `/expedientes/:id` | CUS-10 |
| F2 | Lista de verificación, hallazgos, acta, "no realizada" | `/inspecciones/:id` | CUS-11 |
| F2 | Subsanar (con reemplazo de documento) y verificar | `/expedientes/:id` | CUS-13, CUS-14 |
| F2 | Informe técnico y decisión (bloqueo RF-30) | `/expedientes/:id` | CUS-15, CUS-16 |
| F3 | Cambio de datos e historial | `/establecimientos/:id` | CUS-18 |
| F3 | Expediente con línea de tiempo | `/expedientes/:id` | CUS-19 |
| F3 | Consulta pública sin sesión | `/consulta-publica` | CUS-21 |
| F3 | Bitácora de auditoría | `/admin/bitacora` | CUS-22 |
| F3 | Reportes con exportación CSV | `/reportes` | CUS-23 |
| F3 | Autorizaciones y alertas de vencimiento | `/autorizaciones` | RF-32, RF-33 |

## Requerimientos no funcionales en el frontend

- **RNF-03:** la sesión se cierra tras 15 minutos sin actividad y al vencer el token.
- **RNF-04:** menú y rutas por rol. La API valida de nuevo cada permiso.
- **RNF-10:** la consulta pública solo muestra los campos de `EstablecimientoPublico`.
- **RNF-12 y RNF-13:** tamaño y formato de archivos se validan antes de subirlos.
- **RNF-22:** diseño adaptable; en pantallas angostas el menú se pliega.
- **RNF-23:** los errores muestran el `detail` de la API o un mensaje genérico; nunca detalles técnicos.

## Pruebas

- `src/domain/dominio.test.ts`: validaciones (RUC, archivos, requisitos faltantes), menú por rol y acciones por estado.
- `src/mocks/flujo.test.ts`: recorre CUN-01 completo a través de la capa de servicios, más RF-30, CUS-17, CUS-11 3a, RNF-02 y RNF-04.
- Pruebas integrales con Postman en [`tests/postman`](../tests/postman/README.md).
