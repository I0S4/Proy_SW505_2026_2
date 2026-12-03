# Proy_SW505_2026_2

Sistema de autorización sanitaria de establecimientos privados de salud — curso SW505 Construcción de Software I.

## Estructura (sección 4 del plan de implementación)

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
Documentación/                        -> requerimientos, casos de uso, modelado, plan y guía
```

## Cómo ejecutar

| Qué | Cómo | Detalle |
|---|---|---|
| Sistema completo (8 contenedores) | `cd deploy && cp .env.example .env && bash nginx/generate-cert.sh && docker compose up -d --build` | [`deploy/README.md`](deploy/README.md) |
| Solo el frontend, sin backend | `cd frontend && npm install && npm run dev:mock` | [`frontend/README.md`](frontend/README.md) |
| Backend local (.NET 10, SQL Server y MongoDB) | `dotnet run --project src/AutorizacionSanitaria.Api` | [`src/README.md`](src/README.md) |
| Pruebas unitarias | `dotnet test` y `cd frontend && npm test` | |
| Pruebas integrales | `npx newman run …` | [`tests/postman/README.md`](tests/postman/README.md) |

Cualquier persona puede crear una cuenta de titular desde "Crear una cuenta" en la pantalla de inicio de sesión.
Los usuarios internos (mesa de partes, evaluador, inspector, autoridad) los crea el administrador.
