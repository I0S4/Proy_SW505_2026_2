#!/usr/bin/env bash
# Restaura las tres bases desde deploy/backups/<fecha>/.  Uso:  ./restore.sh <fecha> [--yes]
# Reemplaza los datos actuales. La API se detiene durante la restauración.
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
CARPETA=${1:-}
[ -n "$CARPETA" ] || { echo "Uso: ./restore.sh <fecha>   (carpetas disponibles:)" >&2; ls backups 2>/dev/null >&2 || true; exit 1; }
ORIGEN="backups/$CARPETA"
for f in as.bak mongo.archive; do
  [ -f "$ORIGEN/$f" ] || { echo "No existe $ORIGEN/$f" >&2; exit 1; }
done
[ -f .env ] || { echo "Falta deploy/.env" >&2; exit 1; }
set -a; . ./.env; set +a

DB=AutorizacionSanitaria
MONGO_BASE=${MONGO_BASE:-autorizacion_sanitaria}
BUCKET=${MINIO_BUCKET:-documentos}

if [ "${2:-}" != "--yes" ]; then
  read -r -p "Esto reemplaza los datos actuales con los del respaldo $CARPETA. ¿Continuar? (s/N) " r
  [ "$r" = "s" ] || { echo "Cancelado."; exit 1; }
fi

echo "1/5 Deteniendo la API..."
docker compose stop api

echo "2/5 Restaurando SQL Server..."
docker compose exec -T sqlserver bash -c "mkdir -p /var/opt/mssql/backup"
docker compose cp "$ORIGEN/as.bak" sqlserver:/var/opt/mssql/backup/as.bak
docker compose exec -T -e SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" sqlserver /opt/mssql-tools18/bin/sqlcmd \
  -C -S localhost -U sa -b \
  -Q "USE master; IF DB_ID(N'$DB') IS NOT NULL ALTER DATABASE [$DB] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [$DB] FROM DISK = N'/var/opt/mssql/backup/as.bak' WITH REPLACE; ALTER DATABASE [$DB] SET MULTI_USER;"
docker compose exec -T sqlserver rm -f /var/opt/mssql/backup/as.bak

echo "3/5 Restaurando MongoDB..."
docker compose exec -T mongo mongorestore --quiet \
  --username "$MONGO_USER" --password "$MONGO_PASSWORD" --authenticationDatabase admin \
  --archive --gzip --drop < "$ORIGEN/mongo.archive"

echo "4/5 Restaurando documentos de MinIO..."
if [ -d "$ORIGEN/minio" ]; then
  docker compose cp "$ORIGEN/minio" minio:/tmp/minio-restore
  docker compose exec -T minio mc mb --ignore-existing "local/$BUCKET"
  docker compose exec -T minio mc mirror --quiet --overwrite --remove /tmp/minio-restore "local/$BUCKET"
  docker compose exec -T minio rm -rf /tmp/minio-restore
else
  echo "  (el respaldo no tiene carpeta minio/; se omite)"
fi

echo "5/5 Iniciando la API..."
docker compose start api
if [ -f "$ORIGEN/documentos-local.tar.gz" ]; then
  sleep 5
  docker compose exec -T api tar -xzf - -C /data < "$ORIGEN/documentos-local.tar.gz" \
    || echo "  Aviso: no se pudieron restaurar los documentos locales"
fi

echo "Esperando a que la API responda..."
for i in $(seq 1 30); do
  if curl -ksf https://localhost/api/health >/dev/null; then echo "API en estado Healthy. Restauración terminada."; exit 0; fi
  sleep 3
done
echo "La API no respondió en 90 s. Revisar: docker compose logs api" >&2
exit 1
