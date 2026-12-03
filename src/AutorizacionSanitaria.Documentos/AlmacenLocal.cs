using System.Security.Cryptography;
using System.Text.Json;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
namespace AutorizacionSanitaria.Documentos;

/// <summary>
/// Implementación provisional en disco. El Integrante 3 la cambia por MinIO en AgregarDocumentos.
/// Los enlaces van cifrados y vencen a los 5 minutos, igual que los firmados de MinIO.
/// </summary>
public sealed class AlmacenLocal : IAlmacenArchivos
{
    private static readonly TimeSpan Vigencia = TimeSpan.FromMinutes(5);
    private readonly string _carpeta;
    private readonly ITimeLimitedDataProtector _protector;

    public AlmacenLocal(IConfiguration c, IDataProtectionProvider proteccion)
    {
        _carpeta = Path.GetFullPath(c["Documentos:Carpeta"] ?? "datos-locales/documentos");
        Directory.CreateDirectory(_carpeta);
        _protector = proteccion.CreateProtector("descargas").ToTimeLimitedDataProtector();
    }

    public async Task<string> GuardarAsync(Stream contenido, string extension)
    {
        var clave = $"{Guid.NewGuid():N}.{extension}";
        await using var f = File.Create(Path.Combine(_carpeta, clave));
        await contenido.CopyToAsync(f);
        return clave;
    }

    public (string Url, DateTime ExpiraEn) CrearEnlace(string clave, string nombreArchivo) =>
        ($"/api/archivos/{_protector.Protect(JsonSerializer.Serialize(new[] { clave, nombreArchivo }), Vigencia)}", DateTime.UtcNow + Vigencia);

    public (string Ruta, string Nombre)? Resolver(string enlace)
    {
        try
        {
            var partes = JsonSerializer.Deserialize<string[]>(_protector.Unprotect(enlace))!;
            var ruta = Path.Combine(_carpeta, Path.GetFileName(partes[0]));
            return File.Exists(ruta) ? (ruta, partes[1]) : null;
        }
        catch (CryptographicException) { return null; }
    }
}

public static class RegistroDocumentos
{
    public static IServiceCollection AgregarDocumentos(this IServiceCollection s)
    {
        s.AddDataProtection();
        return s.AddSingleton<AlmacenLocal>().AddSingleton<IAlmacenArchivos>(p => p.GetRequiredService<AlmacenLocal>());
    }
}
