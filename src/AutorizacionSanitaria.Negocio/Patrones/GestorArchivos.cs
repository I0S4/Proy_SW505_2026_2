using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Patrones;

public sealed record OpcionesArchivos(int MaximoMb = 10);

/// <summary>Valida tamaño, formato y tipo real (RNF-12 a RNF-14) y guarda el archivo.</summary>
public sealed class GestorArchivos(IAlmacenArchivos almacen, OpcionesArchivos opciones)
{
    public static readonly string[] FormatosEvidencia = ["pdf", "jpg", "jpeg", "png"];

    public static string Extension(string nombre) => Path.GetExtension(nombre).TrimStart('.').ToLowerInvariant();
    public static bool EsImagen(string nombre) => Extension(nombre) is "jpg" or "jpeg" or "png";

    public async Task ValidarAsync(ArchivoSubido f, IReadOnlyCollection<string> formatos)
    {
        var ext = Extension(f.Nombre);
        if (!formatos.Select(Normal).Contains(Normal(ext)))
            throw new ValidacionException($"El archivo {f.Nombre} tiene un formato no permitido ({string.Join(", ", formatos)}).");
        if (f.Tamano > opciones.MaximoMb * 1024L * 1024L) throw new ArchivoGrandeException($"El archivo {f.Nombre} supera los {opciones.MaximoMb} MB.");
        if (f.Tamano == 0) throw new ValidacionException($"El archivo {f.Nombre} está vacío.");
        if (f.Nombre.Length > 200) throw new ValidacionException("El nombre de un archivo es demasiado largo.");

        var cabecera = new byte[8];
        await using var s = f.Abrir();
        var n = await s.ReadAtLeastAsync(cabecera, 8, throwOnEndOfStream: false);
        if (!CoincideFirma(Normal(ext), cabecera.AsSpan(0, n)))
            throw new ValidacionException($"El contenido de {f.Nombre} no corresponde a un archivo .{ext}.");
    }

    public async Task<Documento> GuardarAsync(ArchivoSubido f, Documento doc, DateTime ahora)
    {
        await using var s = f.Abrir();
        doc.ClaveArchivo = await almacen.GuardarAsync(s, Extension(f.Nombre));
        (doc.NombreArchivo, doc.TamanoBytes, doc.FechaCarga) = (Path.GetFileName(f.Nombre), f.Tamano, ahora);
        return doc;
    }

    private static string Normal(string ext) => ext.ToLowerInvariant() is "jpeg" ? "jpg" : ext.ToLowerInvariant();
    private static bool CoincideFirma(string ext, ReadOnlySpan<byte> c) => ext switch
    {
        "pdf" => c.StartsWith("%PDF-"u8),
        "jpg" => c.StartsWith(new byte[] { 0xFF, 0xD8, 0xFF }),
        "png" => c.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
        _ => true, // otros formatos que el administrador habilite en el catálogo
    };
}
