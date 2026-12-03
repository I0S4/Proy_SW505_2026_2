# Guía de instalación desde cero

Esta guía es para alguien que nunca ha ejecutado el proyecto y parte de una computadora sin nada instalado. Está escrita para **Windows 10 u 11**; al final hay notas para macOS y Linux.

Hay dos formas de ver la página. Elige según lo que necesites:

| | **Opción A: Modo demostración** | **Opción B: Sistema completo** |
|---|---|---|
| Para qué | Ver y usar todas las pantallas (exposiciones, revisar el diseño, desarrollar el frontend) | Probar todo el sistema real: API, bases de datos, correos y documentos |
| Qué instala | Git y Node.js | Git, WSL 2 y Docker Desktop |
| Tiempo aproximado | 15 minutos | 45 minutos (la primera vez descarga varias imágenes) |
| Dónde se guardan los datos | En el navegador | En SQL Server, MongoDB y MinIO |

---

## Paso 0: Requisitos del equipo

- Windows 10 (versión 22H2) o Windows 11.
- **Opción A:** 4 GB de RAM.
- **Opción B:** al menos 8 GB de RAM (SQL Server usa 2 GB por sí solo), 20 GB libres en disco y la virtualización activada.

Para revisar la virtualización: abre el **Administrador de tareas** (`Ctrl + Shift + Esc`) y ve a **Rendimiento → CPU**. Debe decir **Virtualización: Habilitado**. Si dice "Deshabilitado", hay que activarla en la BIOS de la computadora (se busca como *Intel VT-x* o *AMD-V*).

---

## Paso 1: Instalar Git (ambas opciones)

Git sirve para descargar el proyecto. En Windows también instala **Git Bash**, que se usa en la opción B.

1. Abre **Terminal** o **PowerShell** desde el menú Inicio.
2. Ejecuta:
   ```powershell
   winget install --id Git.Git --exact --accept-package-agreements --accept-source-agreements
   ```
   Si `winget` no existe, descarga el instalador de https://git-scm.com/download/win y deja las opciones por defecto.
3. **Cierra y vuelve a abrir** la terminal, y comprueba la instalación:
   ```powershell
   git --version
   ```

## Paso 2: Descargar el proyecto (ambas opciones)

```powershell
cd $HOME\Documents
git clone https://github.com/I0S4/Proy_SW505_2026_2.git
cd Proy_SW505_2026_2
```

---

## Opción A: Modo demostración (solo la página)

### A1. Instalar Node.js

```powershell
winget install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements
```

Si no tienes `winget`, descarga la versión **LTS** de https://nodejs.org. Luego **cierra y vuelve a abrir** la terminal y comprueba:

```powershell
node --version
npm --version
```

Node.js debe ser la versión 22 o superior.

### A2. Instalar las dependencias del frontend

Solo se hace la primera vez y tarda uno o dos minutos:

```powershell
cd frontend
npm install
```

### A3. Abrir la página

```powershell
npm run dev:mock
```

Cuando aparezca `Local: http://localhost:5173/`, abre **http://localhost:5173** en el navegador. Deja la terminal abierta mientras uses la página; para detenerla, presiona `Ctrl + C`.

### A4. Entrar

- En la pantalla de inicio de sesión hay **botones con las cuentas de prueba**, una por rol. Haz clic en una y luego en **Ingresar**. La contraseña de todas es `Demo123!`.
- También puedes usar **"Crear una cuenta"** para registrarte como titular.
- Para borrar todo y empezar de cero, usa **"Reiniciar datos de demostración"** en la pantalla de inicio de sesión.

En este modo la API está simulada dentro del navegador: las pantallas y las reglas del trámite son las mismas, pero los datos se guardan solo en tu navegador.

---

## Opción B: Sistema completo con Docker

### B1. Instalar WSL 2

Docker usa WSL 2 (Linux dentro de Windows).

1. Abre **Terminal (Administrador)**: clic derecho en el menú Inicio → *Terminal (Administrador)*.
2. Ejecuta:
   ```powershell
   wsl --install
   ```
3. **Reinicia la computadora.** Si al volver se abre una ventana de Ubuntu pidiendo usuario y contraseña, crea unos cualquiera.

### B2. Instalar Docker Desktop

En **Terminal (Administrador)**:

```powershell
winget install --id Docker.DockerDesktop --exact --accept-package-agreements --accept-source-agreements
```

También puedes descargarlo de https://www.docker.com/products/docker-desktop/. Elige **Windows – AMD64** si tu procesador es Intel o AMD, o **ARM64** si es Snapdragon.

Durante la instalación:

| Opción | Qué hacer |
|---|---|
| Use WSL 2 instead of Hyper-V | ✅ Marcada |
| Allow Windows Containers | ❌ Sin marcar |

Reinicia o cierra sesión si te lo pide. Luego abre **Docker Desktop**: acepta los términos, elige **Use recommended settings** y puedes omitir el inicio de sesión (**Skip**). Espera a que diga **Engine running**.

Comprueba la instalación en una terminal normal:

```powershell
docker --version
docker compose version
docker run hello-world
```

El último comando debe mostrar *Hello from Docker!*

### B3. Configurar las contraseñas

```powershell
cd deploy
copy .env.example .env
notepad .env
```

En el Bloc de notas:

1. Cambia todas las contraseñas que empiezan con `Cambiar_`.
   - La de SQL Server debe tener mayúscula, minúscula, número y símbolo.
   - La de MongoDB debe ser distinta a la de SQL Server.
2. En `JWT_KEY` pon un texto aleatorio de **32 caracteres o más**.
3. Para tener las cuentas de prueba, cambia `SEED_DEMO=false` por `SEED_DEMO=true`.
4. Guarda y cierra.

El archivo `.env` contiene contraseñas y **no se sube a GitHub**.

### B4. Generar el certificado HTTPS

Abre **Git Bash** desde el menú Inicio y ejecuta:

```bash
cd ~/Documents/Proy_SW505_2026_2/deploy
bash nginx/generate-cert.sh
```

Crea `cert.pem` y `key.pem` en `deploy/nginx/certs/`. Es un certificado local, solo para desarrollo.

### B5. Levantar el sistema

En la misma ventana de Git Bash:

```bash
docker compose up -d --build
```

La primera vez tarda entre 10 y 20 minutos, porque descarga las imágenes y compila la API y la página. Luego revisa el estado:

```bash
docker compose ps
```

Espera a que los **8 contenedores** estén en `running` o `healthy`: `nginx`, `web`, `api`, `sqlserver`, `mongo`, `minio`, `mailpit` y `renipress-mock`.

### B6. Abrir el sistema

| Qué | Dirección | Qué debe verse |
|---|---|---|
| **La página** | https://localhost | El inicio de sesión. El navegador avisará que la conexión no es segura: elige *Configuración avanzada → Continuar*. Es normal con un certificado local |
| Estado de la API | https://localhost/api/health | `Healthy` |
| Correos enviados | http://localhost:8025 | La bandeja de Mailpit |
| Documentos | http://localhost:9001 | La consola de MinIO (usuario y contraseña de `MINIO_ROOT_*` en `.env`) |

Para entrar:

- **Administrador:** usa el `ADMIN_EMAIL` y el `ADMIN_PASSWORD` de tu `.env`.
- **Cuentas de prueba** (si pusiste `SEED_DEMO=true`): `titular@demo.pe`, `mesa@salud.gob.pe`, `evaluador@salud.gob.pe`, `inspector@salud.gob.pe` y `autoridad@salud.gob.pe`, todas con la contraseña `Demo123!`.
- **"Crear una cuenta"** para registrarte como titular.

### B7. Apagar y volver a encender

```bash
docker compose stop      # apaga los contenedores; los datos se conservan
docker compose start     # vuelve a encenderlos
docker compose down      # elimina los contenedores; los datos se conservan
```

> ⚠️ `docker compose down -v` **borra todos los datos**. Úsalo solo para empezar desde cero.

---

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| `winget`, `git`, `node` o `docker` "no se reconoce como un comando" | Cierra y vuelve a abrir la terminal después de instalar. Si sigue, reinicia la computadora |
| `npm run dev:mock` dice que no encuentra `vite` | Ejecuta `npm install` dentro de `frontend` |
| El puerto 5173 está ocupado | Cierra otras terminales donde esté corriendo la página, o usa la dirección que muestre Vite |
| Docker Desktop no arranca o dice que falta WSL | Ejecuta `wsl --update` en Terminal (Administrador) y reinicia |
| `sqlserver` se detiene al iniciar | La contraseña de SQL Server es débil o Docker tiene poca memoria. Revisa `.env` y la memoria en Docker Desktop → *Settings → Resources* |
| La API dice que no se puede conectar a SQL Server | SQL Server todavía está iniciando. Espera un minuto y ejecuta `docker compose restart api` |
| El puerto 80 o 443 está ocupado | Hay otro servidor web (IIS, Apache, Skype antiguo). Deténlo o cambia los puertos en `docker-compose.yml` |
| Error 503 al iniciar sesión muchas veces seguidas | Es el límite de peticiones de seguridad. Espera unos segundos |
| `bash nginx/generate-cert.sh` falla en PowerShell | Ese comando va en **Git Bash**, no en PowerShell |
| Ver qué falla dentro del sistema | `docker compose logs -f api` (o `nginx`, `sqlserver`…) |

Para respaldos, restauración y monitoreo, consulta la **Guía de despliegue y operaciones** de esta misma carpeta.

---

## Notas para macOS y Linux

- **Git y Node.js:** en macOS, `brew install git node`; en Linux, el gestor de paquetes de tu distribución (Node.js 22 o superior).
- **Docker:** en macOS, Docker Desktop (elige Apple Silicon o Intel); en Linux, Docker Engine con el plugin Compose. No hace falta WSL.
- Los comandos de las secciones B3 a B7 se ejecutan en la terminal normal. En lugar de `copy`, usa `cp .env.example .env`, y edita el archivo con cualquier editor.
