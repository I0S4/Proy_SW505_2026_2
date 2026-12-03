#!/usr/bin/env bash
# Respaldo de las tres bases en deploy/backups/<fecha>/ (RNF-18). Se ejecuta desde cualquier carpeta.
# Programarlo una vez al día (cron en Linux/macOS; Programador de tareas con Git Bash en Windows).
set -euo pipefail
export MSYS_NO_PATHCONV=1   # Git Bash en Windows: no convertir las rutas /var/... de los contenedores
cd "$(dirname "$0")"
[ -f .env ] || { echo "Falta deploy/.env (copiar de .env.example)" >&2; exit 1; }
set -a; . ./.env; set +a

DB=AutorizacionSanitaria
MONGO_BASE=${MONGO_BASE:-autorizacion_sanitaria}
BUCKET=${MINIO_BUCKET:-documentos}
CARPETA=$(date +%Y-%m-%d_%H%M)
DESTINO="backups/$CARPETA"
mkdir -p "$DESTINO"
echo "Respaldo en deploy/$DESTINO"

echo "1/4 SQL Server..."
docker compose exec -T sqlserver bash -c "mkdir -p /var/opt/mssql/backup"
docker compose exec -T -e SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" sqlserver /opt/mssql-tools18/bin/sqlcmd \
  -C -S localhost -U sa -b \
  -Q "BACKUP DATABASE [$DB] TO DISK = N'/var/opt/mssql/backup/as.bak' WITH INIT, COMPRESSION, CHECKSUM"
docker compose cp sqlserver:/var/opt/mssql/backup/as.bak "$DESTINO/as.bak"
docker compose exec -T sqlserver rm -f /var/opt/mssql/backup/as.bak

echo "2/4 MongoDB..."
docker compose exec -T mongo mongodump --quiet \
  --username "$MONGO_USER" --password "$MONGO_PASSWORD" --authenticationDatabase admin \
  --db "$MONGO_BASE" --archive --gzip > "$DESTINO/mongo.archive"

echo "3/4 Documentos de MinIO..."
docker compose exec -T minio mc mb --ignore-existing "local/$BUCKET"
docker compose exec -T minio mc mirror --quiet --overwrite "local/$BUCKET" /tmp/minio-backup
docker compose cp minio:/tmp/minio-backup "$DESTINO/minio"
docker compose exec -T minio rm -rf /tmp/minio-backup

echo "4/4 Documentos locales de la API (si existen)..."
docker compose exec -T api tar -czf - -C /data . > "$DESTINO/documentos-local.tar.gz" \
  || echo "  (omitido: la API no está en ejecución)"

# Se borran respaldos antiguos solo si BACKUP_RETENTION_DAYS es mayor que 0
if [ "${BACKUP_RETENTION_DAYS:-14}" -gt 0 ]; then
  find backups -mindepth 1 -maxdepth 1 -type d -mtime "+${BACKUP_RETENTION_DAYS:-14}" -exec rm -rf {} +
fi
echo "Respaldo terminado. Guardar una copia fuera del equipo."
