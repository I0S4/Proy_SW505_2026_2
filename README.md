# Sistema de Autorización Sanitaria

Proyecto del curso **SW505 – Construcción de Software I** (2026-2).

Sistema web para tramitar la **autorización sanitaria de establecimientos privados de salud** (clínicas, policlínicos y centros médicos) ante la autoridad sanitaria (MINSA, DIRESA, GERESA o DIRIS). Cubre todo el trámite:

1. El **titular** crea su cuenta, registra su establecimiento (validando su código RENIPRESS) y presenta la solicitud con sus documentos.
2. **Mesa de partes** verifica la admisibilidad y asigna el expediente.
3. El **evaluador** revisa los documentos y programa la inspección.
4. El **inspector** registra el resultado con una lista de verificación.
5. Si hay observaciones, el titular las **subsana** y se verifican.
6. El evaluador emite el **informe técnico** y la **autoridad** aprueba o deniega.
7. Cualquier ciudadano puede consultar, sin iniciar sesión, qué establecimientos están autorizados.

Además, se lleva el seguimiento de vencimientos, una bitácora de auditoría y reportes. Son 9 módulos y 24 casos de uso; la documentación completa está en [`Documentación/`](Documentación/).

## Integrantes y responsabilidades

Según el plan de implementación:

| Integrante | Responsabilidad | Carpetas principales |
|---|---|---|
| **Integrante 1** | Frontend y pruebas integrales: pantallas de todos los módulos, consulta pública, reportes y pruebas Postman | `frontend/`, `tests/postman/`, `docs/` |
| **Integrante 2** | Negocio y datos: solución .NET por capas, reglas de los módulos, EF Core, MongoDB y pruebas unitarias | `src/` (Dominio, Negocio, Datos, Api), `tests/AutorizacionSanitaria.Negocio.Tests/` |
| **Integrante 3** | Infraestructura, seguridad y documentos: Docker Compose, Nginx, JWT, MinIO, notificaciones, bitácora, monitoreo y respaldos | `deploy/`, `src/` (Integracion, Documentos) |

## Tecnologías

| Capa | Tecnología |
|---|---|
| Presentación | React + TypeScript (Vite) |
| Redirección y seguridad | Nginx (HTTPS, límite de peticiones) + JWT |
| Negocio | ASP.NET Core Web API (.NET 10) |
| Integración | Mailpit (correo simulado) y API RENIPRESS simulada |
| Acceso a datos | SQL Server (EF Core) y MongoDB |
| Gestión documental | MinIO (compatible con S3) |
| Observabilidad | Serilog, health checks y métricas Prometheus |
| Infraestructura | Docker y Docker Compose (8 contenedores) |
| Pruebas | xUnit + Moq, Vitest y Postman/Newman |

## Cómo ejecutarlo

**¿Primera vez?** Sigue la [Guía de instalación desde cero](Documentación/Guía%20de%20instalación%20desde%20cero.md). Explica, paso a paso, qué instalar y cómo abrir la página.

Resumen:

| Qué | Requisitos | Comando |
|---|---|---|
| **Ver la página sin backend** (modo demostración) | Node.js | `cd frontend && npm install && npm run dev:mock` → http://localhost:5173 |
| **Sistema completo** | Docker Desktop y Git | `cd deploy && cp .env.example .env && bash nginx/generate-cert.sh && docker compose up -d --build` → https://localhost |

Cualquier persona puede crear una cuenta de titular desde "Crear una cuenta", en la pantalla de inicio de sesión. Los usuarios internos (mesa de partes, evaluador, inspector, autoridad) los crea el administrador.

## Estructura

```
src/
  AutorizacionSanitaria.Api/          -> endpoints, autenticación, observabilidad
  AutorizacionSanitaria.Negocio/      -> servicios y reglas (M1 a M9)
  AutorizacionSanitaria.Integracion/  -> notificaciones (Mailpit), RENIPRESS
  AutorizacionSanitaria.Datos/        -> EF Core (SQL Server), repositorios MongoDB
  AutorizacionSanitaria.Documentos/   -> servicio MinIO y enlaces firmados
  AutorizacionSanitaria.Dominio/      -> entidades, estados y contratos
  RenipressMock/                      -> API RENIPRESS simulada
tests/
  AutorizacionSanitaria.Negocio.Tests/         -> xUnit + Moq (reglas de negocio)
  AutorizacionSanitaria.Infraestructura.Tests/ -> adaptadores de Integración y Documentos
  postman/                                     -> pruebas integrales por caso de uso
frontend/                             -> React + TypeScript (Vite)
deploy/                               -> docker-compose, nginx, respaldos
docs/contrato-api.md                  -> contrato entre frontend y API
Documentación/                        -> requerimientos, casos de uso, modelado, plan y guías
```

Más detalle en el README de cada parte: [`frontend/`](frontend/README.md), [`src/`](src/README.md), [`deploy/`](deploy/README.md) y [`tests/postman/`](tests/postman/README.md).
