using System.Security.Cryptography;
using System.Text.Json;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
namespace AutorizacionSanitaria.Documentos;

/// <summary>
/// Enlaces de descarga firmados (cifrados con Data Protection) que vencen a los 5 minutos (RF-18).
/// El archivo nunca queda expuesto directamente al público (RNF-14): solo se sirve con un enlace vigente.
/// </summary>
public sealed class EnlacesFirmados(IDataProtectionProvider proteccion)
{
    public static readonly TimeSpan Vigencia = TimeSpan.FromMinutes(5);
    private readonly ITimeLimitedDataProtector _protector = proteccion.CreateProtector("descargas").ToTimeLimitedDataProtector();

    public (string Url, DateTime ExpiraEn) Crear(string clave, string nombreArchivo) =>
        ($"/api/archivos/{_protector.Protect(JsonSerializer.Serialize(new[] { clave, nombreArchivo }), Vigencia)}", DateTime.UtcNow + Vigencia);

    public (string Clave, string Nombre)? Resolver(string enlace)
    {
        try
        {
            var partes = JsonSerializer.Deserialize<string[]>(_protector.Unprotect(enlace))!;
            return (partes[0], partes[1]);
        }
        catch (Exception e) when (e is CryptographicException or JsonException or FormatException) { return null; }
    }
}

/// <summary>Almacenamiento en disco: para desarrollar sin Docker. En el despliegue se usa MinIO.</summary>
public sealed class AlmacenLocal : IAlmacenArchivos
{
    private readonly string _carpeta;
    private readonly EnlacesFirmados _enlaces;

    public AlmacenLocal(IConfiguration c, EnlacesFirmados enlaces)
    {
        _carpeta = Path.GetFullPath(c["Documentos:Carpeta"] ?? "datos-locales/documentos");
        Directory.CreateDirectory(_carpeta);
        _enlaces = enlaces;
    }

    public async Task<string> GuardarAsync(Stream contenido, string extension)
    {
        var clave = $"{Guid.NewGuid():N}.{extension}";
        await using var f = File.Create(Path.Combine(_carpeta, clave));
        await contenido.CopyToAsync(f);
        return clave;
    }

    public (string Url, DateTime ExpiraEn) CrearEnlace(string clave, string nombreArchivo) => _enlaces.Crear(clave, nombreArchivo);

    public Task<Stream?> AbrirAsync(string clave)
    {
        var ruta = Path.Combine(_carpeta, Path.GetFileName(clave));
        return Task.FromResult<Stream?>(File.Exists(ruta) ? File.OpenRead(ruta) : null);
    }

    public Task<bool> DisponibleAsync(CancellationToken ct = default) => Task.FromResult(Directory.Exists(_carpeta));
}

public static class RegistroDocumentos
{
    /// <summary>Con Minio:Endpoint configurado usa MinIO (despliegue); si no, una carpeta local.</summary>
    public static IServiceCollection AgregarDocumentos(this IServiceCollection s, IConfiguration c)
    {
        var dp = s.AddDataProtection().SetApplicationName("autorizacion-sanitaria");
        // Claves persistentes: los enlaces siguen valiendo si la API se reinicia dentro de los 5 minutos.
        if (c["Documentos:CarpetaClaves"] is { Length: > 0 } claves) dp.PersistKeysToFileSystem(new DirectoryInfo(claves));
        s.AddSingleton<EnlacesFirmados>();

        if (OpcionesMinio.Desde(c) is { } minio)
        {
            s.AddSingleton(minio);
            return s.AddSingleton<IAlmacenArchivos, AlmacenMinio>();
        }
        return s.AddSingleton<IAlmacenArchivos, AlmacenLocal>();
    }
}
