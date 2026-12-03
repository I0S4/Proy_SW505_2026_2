# Pruebas integrales (Postman / Newman)

Paso 7 del orden de construcción del plan de implementación: cada caso de uso se prueba de punta a punta contra la API. Es uno de los criterios de "terminado": **pasa su prueba integral en Postman**.

| Archivo | Contenido |
|---|---|
| `AutorizacionSanitaria.postman_collection.json` | 19 carpetas, 121 peticiones, 219 aserciones. **Generado**: no editar a mano |
| `generar-coleccion.mjs` | Generador de la colección. Para agregar o cambiar pruebas se edita este archivo y se ejecuta `node tests/postman/generar-coleccion.mjs` |
| `mock.postman_environment.json` | Contra la API simulada del frontend (`http://localhost:8080/api`) |
| `docker.postman_environment.json` | Contra el sistema desplegado con Docker (`https://localhost/api`). Cambiar `adminPassword` por el `ADMIN_PASSWORD` del `.env` |
| `archivos/` | PDF y JPG de muestra que se adjuntan en las peticiones multipart |

## Cómo ejecutar

La colección solo necesita la cuenta del administrador: crea usuarios de prueba con correos únicos (`<rol>.<runId>@prueba.pe`), así que se puede ejecutar muchas veces sobre la misma base de datos. El titular de la prueba se crea con el registro público (`/auth/registro`).

**Contra el sistema desplegado:**

```bash
cd tests/postman
npx newman run AutorizacionSanitaria.postman_collection.json -e docker.postman_environment.json --working-dir . --insecure
```

**Contra la API simulada** (sirve para probar la colección antes de que exista el backend):

```bash
cd frontend && npm run api:mock      # en otra terminal
cd tests/postman
npx newman run AutorizacionSanitaria.postman_collection.json -e mock.postman_environment.json --working-dir .
```

**Desde Postman:** importar la colección y el entorno, y en *Settings → General → Working directory* elegir la carpeta `tests/postman` para que encuentre `archivos/`. Ejecutar la colección completa con el *Collection Runner*: las carpetas dependen de las anteriores.

> Nginx limita el login a 10 peticiones por segundo (RNF-07 de la guía). Si una ejecución recibe 503 en la carpeta 02, agregar `--delay-request 150`.

## Cobertura

| Carpeta | Casos de uso | Requerimientos | Flujos alternos y negativos |
|---|---|---|---|
| 00 Preparación | — | `/health` | — |
| 01 Usuarios y roles | CUS-02 | RF-39 | correo duplicado → 409 |
| 01b Crear cuenta | CUS-01 (registro público) | RF-39, RNF-04 | pedir rol Administrador → igual sale Titular; la cuenta nueva no ve autorizaciones ajenas; correo repetido → 409; contraseña débil → 400 |
| 02 Iniciar sesión | CUS-01 | RF-39, RNF-02, RNF-04 | contraseña incorrecta → 401; sin token → 401; 5 intentos → 423; accesos por rol → 403 |
| 03 Catálogo | CUS-05 | RF-13 a RF-15 | versión del catálogo aumenta al modificar; titular → 403 |
| 04 Titular | CUS-03 | RF-01 | no registrado → 404; doble registro → 409 |
| 05 Establecimiento | CUS-04, CUS-24 | RF-02 a RF-06 | código RENIPRESS inexistente; sin sedes → 400 |
| 06 Solicitud | CUS-06 | RF-07, RF-08, RF-16 | 4a: falta requisito obligatorio → 400 |
| 07 Admisibilidad | CUS-07, CUS-08, CUS-13 | RF-09 a RF-11 | sin recibir → 409; observado y completado por el titular |
| 08 Evaluación | CUS-09, CUS-12 | RF-18, RF-24, RF-25 | no conforme sin observación → 400; inspección con observaciones → 409 |
| 09 Subsanación | CUS-13, CUS-14 | RF-17, RF-26, RF-27 | reemplazo de documento con versión 2; verificación no levantada |
| 10 Inspección | CUS-10, CUS-11 | RF-20 a RF-24 | 3a no realizada y reprogramación; sin acta → 400; 6a hallazgos → Observado; informe con observaciones → 409 |
| 11 Decisión | CUS-15, CUS-16 | RF-28 a RF-32 | resumen corto → 400; titular decide → 403; sin resolución → 400 |
| 12 RF-30 | CUS-16 | RF-30 | aprobar con requisito no conforme → 409; denegar sí |
| 13 Renovación | CUS-17 | RF-12 | sin autorización anterior → 400 |
| 14 Cambios | CUS-18 | RF-34, RF-35 | — |
| 15 Consultas | CUS-19, CUS-20 | RF-18, RF-19, RF-33, RF-35, RF-36 | bandeja filtrada por estado |
| 16 Consulta pública | CUS-21 | RF-37, RF-38, RNF-10 | no expone RUC, representante ni datos internos; sin criterios → 400 |
| 17 Bitácora y reportes | CUS-22, CUS-23 | RF-41, RF-42 | titular → 403 |

En todas las respuestas de error (400, 409, 423) se comprueba que haya un `title` o `detail` legible (RNF-23).

## Resultado de referencia

Contra la API simulada (`npm run api:mock`) el 3 de diciembre de 2026: **121 peticiones, 219 aserciones, 0 fallos**.
Pendiente: ejecutarla contra el sistema desplegado con Docker (`docker.postman_environment.json`).
