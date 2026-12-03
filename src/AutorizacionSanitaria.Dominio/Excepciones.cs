namespace AutorizacionSanitaria.Dominio;

/// <summary>Error previsto, con un mensaje que se puede mostrar al usuario (RNF-23).</summary>
public abstract class AppException(int codigo, string mensaje) : Exception(mensaje)
{
    public int Codigo { get; } = codigo;
}

public sealed class ValidacionException(string mensaje, IReadOnlyDictionary<string, string[]>? errores = null) : AppException(400, mensaje)
{
    public IReadOnlyDictionary<string, string[]> Errores { get; } = errores ?? new Dictionary<string, string[]>();
}
public sealed class NoAutenticadoException(string mensaje) : AppException(401, mensaje);
public sealed class AccesoDenegadoException(string mensaje) : AppException(403, mensaje);
public sealed class NoEncontradoException(string mensaje = "No se encontró el recurso solicitado.") : AppException(404, mensaje);
public sealed class ReglaNegocioException(string mensaje) : AppException(409, mensaje);
public sealed class ArchivoGrandeException(string mensaje) : AppException(413, mensaje);
public sealed class CuentaBloqueadaException(string mensaje) : AppException(423, mensaje);
public sealed class ServicioNoDisponibleException(string mensaje) : AppException(503, mensaje);
