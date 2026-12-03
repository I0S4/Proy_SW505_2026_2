# Contenedor "api" de la guía de despliegue (ASP.NET Core, .NET 10). Contexto: src/
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# 1) Solo los proyectos, para que la restauración de paquetes quede en caché
COPY Directory.Build.props ./
COPY AutorizacionSanitaria.Api/AutorizacionSanitaria.Api.csproj AutorizacionSanitaria.Api/
COPY AutorizacionSanitaria.Negocio/AutorizacionSanitaria.Negocio.csproj AutorizacionSanitaria.Negocio/
COPY AutorizacionSanitaria.Datos/AutorizacionSanitaria.Datos.csproj AutorizacionSanitaria.Datos/
COPY AutorizacionSanitaria.Dominio/AutorizacionSanitaria.Dominio.csproj AutorizacionSanitaria.Dominio/
COPY AutorizacionSanitaria.Integracion/AutorizacionSanitaria.Integracion.csproj AutorizacionSanitaria.Integracion/
COPY AutorizacionSanitaria.Documentos/AutorizacionSanitaria.Documentos.csproj AutorizacionSanitaria.Documentos/
RUN dotnet restore AutorizacionSanitaria.Api/AutorizacionSanitaria.Api.csproj
# 2) El código
COPY . .
RUN dotnet publish AutorizacionSanitaria.Api/AutorizacionSanitaria.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
# /data: documentos locales y claves de los enlaces firmados (volumen api-data). Lo escribe el usuario sin privilegios.
RUN mkdir -p /data/documentos /data/claves && chown -R $APP_UID /data
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "AutorizacionSanitaria.Api.dll"]
