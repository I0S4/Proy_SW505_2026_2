# deploy/ – Infraestructura y operación

Despliegue completo con Docker Compose. Los pasos, la operación diaria y los problemas frecuentes están en
`Documentación/Guía de despliegue y operaciones.pdf`. Esta carpeta es lo que esa guía describe.

## Inicio rápido (desde esta carpeta)

```bash
cp .env.example .env            # completar contraseñas y JWT_KEY (openssl rand -hex 32)
bash nginx/generate-cert.sh     # certificado HTTPS autofirmado
docker compose up -d --build
docker compose ps               # los 8 contenedores en running / healthy
```

Verificar: https://localhost (aviso del certificado: aceptar), https://localhost/api/health → `Healthy`.

## Contenido

| Archivo | Para qué sirve |
|---|---|
| `docker-compose.yml` | Los 8 contenedores, red interna, volúmenes y healthchecks. MinIO usa la imagen `pgsty/silo` (ver nota abajo) |
| `.env.example` | Variables de entorno (se copia como `.env`, que no se sube a GitHub) |
| `nginx/nginx.conf` | Entrada única: HTTPS, redirección, `/api/` → API, límite de login, `X-Request-Id`, 20 MB |
| `nginx/generate-cert.sh` | Certificado autofirmado para desarrollo |
| `backup.sh` | Respaldo de SQL Server, MongoDB y documentos en `backups/<fecha>/` |
| `restore.sh <fecha>` | Restaura desde un respaldo (detiene y reinicia la API) |
| `../src/Dockerfile` | Imagen de la API |
| `../src/RenipressMock/` | API RENIPRESS simulada (contenedor `renipress-mock`) |
| `../frontend/Dockerfile` | Imagen `web` (ya existía) |

En Windows, los `.sh` se ejecutan con Git Bash (o WSL). `.gitattributes` fuerza finales de línea LF.

## Estado frente al código de la API

El despliegue arranca con la API actual, pero la guía describe más de lo que el código hace hoy:

| La guía dice | Hoy en el código | Falta |
|---|---|---|
| Documentos en MinIO | `AlmacenLocal` (carpeta `/data/documentos`, volumen `api-data`) | Adaptador MinIO. `backup.sh` ya respalda ambos sitios |
| Notificaciones por Mailpit | `NotificadorRegistro` (solo escribe en el log) | Adaptador SMTP (`Smtp__Host`, `Smtp__Port` ya llegan a la API) |
| Validación en RENIPRESS-mock | `RenipressSimulado` en memoria | Adaptador HTTP (`Renipress__Url` ya llega a la API) |
| `/api/health` revisa dependencias | `AddHealthChecks()` sin comprobaciones: responde Healthy aunque falle una base | Agregar checks de SQL Server y MongoDB |
| `/api/metrics` | No existe | Endpoint de métricas (RNF-08) |
| Logs JSON con Serilog y `RequestId` | Logs de consola por defecto | Serilog. Nginx ya envía `X-Request-Id` |

Los volúmenes son cuatro (`sql-data`, `mongo-data`, `minio-data`, `api-data`); la guía menciona tres.

## Nota sobre MinIO

MinIO retiró sus imágenes públicas (`minio/minio` y `minio/mc`) de Docker Hub en septiembre de 2026 y Quay exige cuenta
desde entonces, por lo que `docker compose up` fallaba con `pull access denied`. Se usa `pgsty/silo`, un fork comunitario
compatible: mismas variables `MINIO_*`, mismo puerto (9000) y consola (9001), misma API S3. Los respaldos de documentos
se hacen con el cliente `mc` que trae esa imagen, ejecutado dentro del contenedor `minio`.
