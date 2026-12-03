#!/usr/bin/env bash
# Genera el certificado HTTPS autofirmado (solo para desarrollo) en deploy/nginx/certs/.
set -euo pipefail
export MSYS_NO_PATHCONV=1   # en Git Bash evita que "/CN=localhost" se convierta en una ruta de Windows
cd "$(dirname "$0")/certs"
openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
  -keyout key.pem -out cert.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
echo "Certificado creado en $(pwd): cert.pem y key.pem (vigencia: 365 días)"
