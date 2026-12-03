using System.Text.Json;
using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
namespace AutorizacionSanitaria.Api.Controladores;

[ApiController]
public abstract class ControladorBase : ControllerBase
{
    /// <summary>Multipart del contrato: "datos" es un JSON y "archivos" los ficheros en el mismo orden.</summary>
    protected T Leer<T>(string? datos)
    {
        var opciones = HttpContext.RequestServices.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;
        try { return JsonSerializer.Deserialize<T>(datos ?? "{}", opciones) ?? throw new JsonException(); }
        catch (JsonException) { throw new ValidacionException("El campo \"datos\" debe ser un JSON válido."); }
    }

    protected static List<ArchivoSubido> Archivos(List<IFormFile>? archivos) =>
        (archivos ?? []).Select(f => new ArchivoSubido(Path.GetFileName(f.FileName), f.Length, f.OpenReadStream)).ToList();
}
