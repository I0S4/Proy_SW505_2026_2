using System.Text.Json.Serialization;
using AutorizacionSanitaria.Api;
using AutorizacionSanitaria.Api.Seguridad;
using AutorizacionSanitaria.Datos;
using AutorizacionSanitaria.Documentos;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Integracion;
using AutorizacionSanitaria.Negocio;
using AutorizacionSanitaria.Negocio.Patrones;
using AutorizacionSanitaria.Negocio.Servicios;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Prometheus;

const long MaximoPeticion = 100L * 1024 * 1024; // varios archivos; cada uno se limita aparte (RNF-12)
var builder = WebApplication.CreateBuilder(args);
var c = builder.Configuration;

builder.AgregarLogs();
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = MaximoPeticion);
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = MaximoPeticion);
builder.Services.AgregarDatos(c).AgregarIntegracion(c).AgregarDocumentos(c)
    .AgregarNegocio(new OpcionesArchivos(c.GetValue("Documentos:MaximoMb", 10)), new OpcionesSeguridad(c.GetValue("Seguridad:MaxIntentos", 5), c.GetValue("Seguridad:MinutosBloqueo", 15)));
builder.Services.AgregarSeguridad(c);
builder.Services.AddHostedService<TareaVencimientos>();
builder.Services.AgregarSalud();
builder.Services.AddExceptionHandler<ManejadorErrores>();
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Title = ctx.ProblemDetails.Detail = ManejadorErrores.Mensaje(ctx.ProblemDetails.Status ?? 500));
builder.Services.AddControllers(o => o.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true)
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)))
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = _ =>
        new BadRequestObjectResult(new ProblemDetails { Title = ManejadorErrores.Mensaje(400), Detail = ManejadorErrores.Mensaje(400), Status = 400 }));

var app = builder.Build();
app.UsarRequestId();
app.UsarLogPeticiones();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRouting();
app.UseHttpMetrics(); // peticiones, códigos de estado y tiempos de respuesta por ruta (RNF-08)
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers().RequireAuthorization();
app.MapHealthChecks("/api/health");
app.MapMetrics("/api/metrics"); // Nginx solo lo deja ver desde la red interna

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<ContextoDatos>().Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<Semilla>().EjecutarAsync(c["ADMIN_EMAIL"], c["ADMIN_PASSWORD"], c.GetValue("Semilla:Demo", false));
    // Crea el bucket de documentos en MinIO (guía, paso 6). Si aún no responde, se reintenta al guardar o en /api/health.
    if (!await scope.ServiceProvider.GetRequiredService<IAlmacenArchivos>().DisponibleAsync())
        app.Logger.LogWarning("El almacenamiento de documentos todavía no responde; se reintentará.");
}
app.Run();
