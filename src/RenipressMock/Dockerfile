# Contenedor "renipress-mock". Se construye con contexto src/ (ver deploy/docker-compose.yml).
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Directory.Build.props ./
COPY RenipressMock/RenipressMock.csproj RenipressMock/
RUN dotnet restore RenipressMock/RenipressMock.csproj
COPY RenipressMock/ RenipressMock/
RUN dotnet publish RenipressMock/RenipressMock.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "RenipressMock.dll"]
