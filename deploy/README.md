# deploy/ – Infraestructura y operación

Despliegue completo con Docker Compose. Los pasos, la operación diaria y los problemas frecuentes están en
`Documentación/Guía de despliegue y operaciones.pdf`. Esta carpeta es lo que esa guía describe.

## Inicio rápido (desde esta carpeta)

```bash
cp .env.example .env            # completar contraseñas y JWT_KEY (openssl rand -hex 32)
bash nginx/generate-cert.sh     # certificado HTTPS autofirmado (no se sube a GitHub)
docker compose up -d --build
docker compose ps               # los 8 contenedores en running / healthy
```

Verificar: https://localhost (aviso del certificado: aceptar), https://localhost/api/health → `Healthy`,
https://localhost/api/metrics, Mailpit en http://localhost:8025 y la consola de MinIO en http://localhost:9001.

Para la exposición, poner `SEED_DEMO=true` en `.env` antes del primer `up`: carga las cuentas de demostración
(`mesa@`, `evaluador@`, `inspector@`, `autoridad@salud.gob.pe`, `titular@demo.pe`, clave `Demo123!`).

## Contenido

| Archivo | Para qué sirve |
|---|---|
| `docker-compose.yml` | Los 8 contenedores, red interna, volúmenes y healthchecks. MinIO usa la imagen `pgsty/silo` (ver nota abajo) |
| `.env.example` | Variables de entorno (se copia como `.env`, que no se sube a GitHub) |
| `nginx/nginx.conf` | Entrada única: HTTPS, redirección, `/api/` → API, límite de login y registro, `/api/metrics` solo desde la red local, `X-Request-Id`, 20 MB |
| `nginx/generate-cert.sh` | Certificado autofirmado para desarrollo |
| `backup.sh` | Respaldo de SQL Server, MongoDB y documentos en `backups/<fecha>/` |
| `restore.sh <fecha>` | Restaura desde un respaldo (detiene y reinicia la API) |
| `../src/Dockerfile` | Imagen de la API |
| `../src/RenipressMock/` | API RENIPRESS simulada (contenedor `renipress-mock`) |
| `../frontend/Dockerfile` | Imagen `web` |

En Windows, los `.sh` se ejecutan con Git Bash (o WSL). `.gitattributes` fuerza finales de línea LF.

## Estado frente a la guía

Todo lo que describe la guía está implementado:

| La guía dice | Implementación |
|---|---|
| Documentos en MinIO con enlaces firmados | `AlmacenMinio` (bucket privado) + enlaces firmados por la API que vencen a los 5 min |
| Notificaciones por Mailpit | `NotificadorSmtp` (`Smtp__Host=mailpit`) |
| Validación en RENIPRESS-mock | `RenipressHttp` → contenedor `renipress-mock` |
| `/api/health` revisa dependencias | SQL Server y MongoDB (`Unhealthy`), MinIO (`Degraded`) |
| `/api/metrics` | Prometheus (`prometheus-net`), solo accesible desde la red local o de Docker |
| Logs JSON con Serilog y `RequestId` | Serilog `RenderedCompactJsonFormatter` con el `X-Request-Id` de Nginx |

Diferencia menor: los volúmenes son cuatro (`sql-data`, `mongo-data`, `minio-data` y `api-data`, este último para las
claves de los enlaces firmados); la guía menciona tres.

## Seguridad del repositorio

- `.env`, `backups/` y `nginx/certs/*.pem` están en `.gitignore`.
- **El certificado y la clave privada estuvieron publicados en GitHub** (commit 97a6ed1). Se quitaron del repositorio,
  pero siguen en el historial: cada integrante debe regenerarlos con `bash nginx/generate-cert.sh`.

## Nota sobre MinIO

MinIO retiró sus imágenes públicas (`minio/minio` y `minio/mc`) de Docker Hub en septiembre de 2026 y Quay exige cuenta
desde entonces, por lo que `docker compose up` fallaba con `pull access denied`. Se usa `pgsty/silo`, un fork comunitario
compatible: mismas variables `MINIO_*`, mismo puerto (9000) y consola (9001), misma API S3. Los respaldos de documentos
se hacen con el cliente `mc` que trae esa imagen, ejecutado dentro del contenedor `minio`.
