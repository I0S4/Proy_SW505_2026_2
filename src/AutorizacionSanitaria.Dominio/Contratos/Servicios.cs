namespace AutorizacionSanitaria.Dominio.Contratos;

// Puertos hacia los módulos del Integrante 3 (patrón Adapter): se reemplaza la implementación sin tocar el negocio.

public sealed record RespuestaRenipress(bool Valido, string? NombreRegistrado, bool NoDisponible = false);
public interface IServicioRenipress { Task<RespuestaRenipress> ValidarAsync(string codigo); }

public interface INotificador { Task EnviarAsync(string destinatario, string asunto, string mensaje); }

public interface IAlmacenArchivos
{
    /// <summary>Guarda con un nombre único y devuelve su clave (RNF-14).</summary>
    Task<string> GuardarAsync(Stream contenido, string extension);
    /// <summary>Enlace firmado de descarga con vigencia corta (RF-18).</summary>
    (string Url, DateTime ExpiraEn) CrearEnlace(string clave, string nombreArchivo);
    /// <summary>Abre el contenido de un archivo guardado; null si no existe.</summary>
    Task<Stream?> AbrirAsync(string clave);
    /// <summary>Comprueba que el almacenamiento responde (health check).</summary>
    Task<bool> DisponibleAsync(CancellationToken ct = default);
}

public interface IHashContrasena { string Crear(string contrasena); bool Verificar(string hash, string contrasena); }
public interface IEmisorTokens { (string Token, DateTime ExpiraEn) Emitir(Entidades.Usuario usuario); }

public interface IReloj { DateTime Ahora { get; } DateOnly Hoy { get; } }

/// <summary>Usuario de la petición en curso.</summary>
public interface ISesion { Entidades.Usuario? Usuario { get; } string? Ip { get; } }

public sealed record ArchivoSubido(string Nombre, long Tamano, Func<Stream> Abrir);
