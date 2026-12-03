using AutorizacionSanitaria.Datos;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using MongoDB.Bson;
using MongoDB.Driver;
using Prometheus;
using Serilog;
using Serilog.Context;
using Serilog.Events;
using Serilog.Formatting.Compact;
namespace AutorizacionSanitaria.Api;

// Capa de Observabilidad y auditoría: logs estructurados, salud de las dependencias y métricas (RNF-06, RNF-08).

public static class Observabilidad
{
    /// <summary>Logs en JSON (Serilog) con el RequestId que asigna Nginx. En desarrollo, texto legible.</summary>
    public static void AgregarLogs(this WebApplicationBuilder b)
    {
        var json = !b.Environment.IsDevelopment();
        b.Services.AddSerilog((_, cfg) =>
        {
            cfg.MinimumLevel.Information()
                .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
                .MinimumLevel.Override("Microsoft.EntityFrameworkCore", LogEventLevel.Warning)
                .MinimumLevel.Override("System.Net.Http.HttpClient", LogEventLevel.Warning)
                .Enrich.FromLogContext()
                .Enrich.WithProperty("Aplicacion", "autorizacion-sanitaria-api");
            if (json) cfg.WriteTo.Console(new RenderedCompactJsonFormatter());
            else cfg.WriteTo.Console(outputTemplate: "[{Timestamp:HH:mm:ss} {Level:u3}] {Message:lj} {RequestId}{NewLine}{Exception}");
        });
    }

    public static IServiceCollection AgregarSalud(this IServiceCollection s)
    {
        s.AddHealthChecks()
            .AddCheck<SaludSqlServer>("sqlserver", tags: ["bd"])
            .AddCheck<SaludMongo>("mongodb", tags: ["bd"])
            // Sin documentos el sistema sigue atendiendo consultas: queda "Degraded", no "Unhealthy".
            .AddCheck<SaludDocumentos>("documentos", failureStatus: HealthStatus.Degraded);
        return s;
    }

    /// <summary>Toma el X-Request-Id de Nginx (o genera uno) y lo agrega a todos los logs de la petición.</summary>
    public static IApplicationBuilder UsarRequestId(this IApplicationBuilder app) => app.Use(async (ctx, next) =>
    {
        var cabecera = ctx.Request.Headers["X-Request-Id"].FirstOrDefault();
        var id = cabecera is { Length: > 0 and <= 100 } ? cabecera : ctx.TraceIdentifier;
        ctx.TraceIdentifier = id;
        if (cabecera is null) ctx.Response.Headers["X-Request-Id"] = id; // detrás de Nginx la cabecera ya la agrega él
        using (LogContext.PushProperty("RequestId", id)) await next();
    });

    /// <summary>Un log por petición con método, ruta (sin parámetros, RNF-11), estado y duración.</summary>
    public static IApplicationBuilder UsarLogPeticiones(this IApplicationBuilder app) => app.UseSerilogRequestLogging(o =>
    {
        o.MessageTemplate = "HTTP {RequestMethod} {RequestPath} → {StatusCode} en {Elapsed:0} ms";
        o.GetLevel = (ctx, _, e) => e != null || ctx.Response.StatusCode >= 500 ? LogEventLevel.Error
            : ctx.Request.Path.StartsWithSegments("/api/health") || ctx.Request.Path.StartsWithSegments("/api/metrics") ? LogEventLevel.Debug
            : LogEventLevel.Information;
    });
}

/// <summary>Métricas de negocio para Prometheus, además de las HTTP de UseHttpMetrics (RNF-08).</summary>
public static class Metricas
{
    public static readonly Counter SolicitudesRegistradas = Metrics.CreateCounter(
        "as_solicitudes_registradas_total", "Solicitudes registradas por los titulares (CUS-06).");
    public static readonly Counter Errores = Metrics.CreateCounter(
        "as_errores_total", "Respuestas de error devueltas por la API, por código HTTP.", new CounterConfiguration { LabelNames = ["codigo"] });
    public static readonly Counter Logins = Metrics.CreateCounter(
        "as_inicios_sesion_total", "Intentos de inicio de sesión por resultado.", new CounterConfiguration { LabelNames = ["resultado"] });
}

public sealed class SaludSqlServer(ContextoDatos db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default) =>
        await db.Database.CanConnectAsync(ct) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy("SQL Server no responde");
}

public sealed class SaludMongo(IMongoDatabase db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
    {
        try
        {
            await db.RunCommandAsync<BsonDocument>(new BsonDocument("ping", 1), cancellationToken: ct);
            return HealthCheckResult.Healthy();
        }
        catch (Exception e) { return HealthCheckResult.Unhealthy("MongoDB no responde", e); }
    }
}

public sealed class SaludDocumentos(IAlmacenArchivos almacen) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default) =>
        await almacen.DisponibleAsync(ct) ? HealthCheckResult.Healthy() : new HealthCheckResult(context.Registration.FailureStatus, "El almacenamiento de documentos no responde");
}
