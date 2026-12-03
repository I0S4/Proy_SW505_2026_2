using System.Text.Json.Serialization;
using AutorizacionSanitaria.Api;
using AutorizacionSanitaria.Api.Seguridad;
using AutorizacionSanitaria.Datos;
using AutorizacionSanitaria.Documentos;
using AutorizacionSanitaria.Integracion;
using AutorizacionSanitaria.Negocio;
using AutorizacionSanitaria.Negocio.Patrones;
using AutorizacionSanitaria.Negocio.Servicios;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

const long MaximoPeticion = 100L * 1024 * 1024; // varios archivos; cada uno se limita aparte (RNF-12)
var builder = WebApplication.CreateBuilder(args);
var c = builder.Configuration;

builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = MaximoPeticion);
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = MaximoPeticion);
builder.Services.AgregarDatos(c).AgregarIntegracion().AgregarDocumentos()
    .AgregarNegocio(new OpcionesArchivos(c.GetValue("Documentos:MaximoMb", 10)), new OpcionesSeguridad(c.GetValue("Seguridad:MaxIntentos", 5), c.GetValue("Seguridad:MinutosBloqueo", 15)));
builder.Services.AgregarSeguridad(c);
builder.Services.AddHostedService<TareaVencimientos>();
builder.Services.AddHealthChecks();
builder.Services.AddExceptionHandler<ManejadorErrores>();
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Title = ctx.ProblemDetails.Detail = ManejadorErrores.Mensaje(ctx.ProblemDetails.Status ?? 500));
builder.Services.AddControllers(o => o.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true)
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false)))
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = _ =>
        new BadRequestObjectResult(new ProblemDetails { Title = ManejadorErrores.Mensaje(400), Detail = ManejadorErrores.Mensaje(400), Status = 400 }));

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers().RequireAuthorization();
app.MapHealthChecks("/api/health");

using (var scope = app.Services.CreateScope())
{
    await scope.ServiceProvider.GetRequiredService<ContextoDatos>().Database.MigrateAsync();
    await scope.ServiceProvider.GetRequiredService<Semilla>().EjecutarAsync(c["ADMIN_EMAIL"], c["ADMIN_PASSWORD"], c.GetValue("Semilla:Demo", false));
}
app.Run();
