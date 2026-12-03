using AutorizacionSanitaria.Dominio;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
namespace AutorizacionSanitaria.Api;

/// <summary>Convierte las excepciones en ProblemDetails en español, sin detalles técnicos (RNF-23).</summary>
public sealed class ManejadorErrores(ILogger<ManejadorErrores> log) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception e, CancellationToken ct)
    {
        var (codigo, mensaje) = e switch
        {
            AppException a => (a.Codigo, a.Message),
            BadHttpRequestException b => (b.StatusCode, Mensaje(b.StatusCode)),
            InvalidDataException => (413, Mensaje(413)),
            _ => (500, Mensaje(500)),
        };
        if (codigo == 500) log.LogError(e, "Error no controlado en {Ruta}", ctx.Request.Path);
        Metricas.Errores.WithLabels(codigo.ToString()).Inc();
        var p = new ProblemDetails { Title = mensaje, Detail = mensaje, Status = codigo };
        if (e is ValidacionException { Errores.Count: > 0 } v) p.Extensions["errors"] = v.Errores;
        ctx.Response.StatusCode = codigo;
        await ctx.Response.WriteAsJsonAsync(p, options: null, contentType: "application/problem+json", ct);
        return true;
    }

    public static string Mensaje(int codigo) => codigo switch
    {
        400 => "Los datos enviados no son válidos. Revise el formulario.",
        401 => "Su sesión no es válida o ha expirado. Inicie sesión nuevamente.",
        403 => "No tiene permisos para realizar esta acción.",
        404 => "No se encontró el recurso solicitado.",
        405 => "Operación no permitida.",
        413 => "El archivo supera el tamaño máximo permitido.",
        415 => "El formato de la petición no es válido.",
        _ => "Ocurrió un error inesperado. Intente nuevamente.",
    };
}
