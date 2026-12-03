using System.Text.RegularExpressions;
using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Comun;

/// <summary>Junta los errores por campo y lanza un solo 400.</summary>
public sealed partial class Validador
{
    private readonly Dictionary<string, List<string>> _errores = [];

    public Validador Si(bool hayError, string campo, string mensaje)
    {
        if (!hayError) return this;
        if (!_errores.TryGetValue(campo, out var lista)) _errores[campo] = lista = [];
        lista.Add(mensaje);
        return this;
    }
    public Validador Texto(string? valor, int maximo, string campo, string mensajeVacio) =>
        Si(string.IsNullOrWhiteSpace(valor), campo, mensajeVacio).Maximo(valor, maximo, campo);
    public Validador Maximo(string? valor, int maximo, string campo) =>
        Si(valor?.Trim().Length > maximo, campo, $"El texto supera los {maximo} caracteres.");
    public void Lanzar()
    {
        if (_errores.Count > 0)
            throw new ValidacionException(_errores.Values.First()[0], _errores.ToDictionary(e => e.Key, e => e.Value.ToArray()));
    }

    public static bool EsCorreo(string? v) => v != null && Correo().IsMatch(v.Trim());
    public static bool EsCodigoRenipress(string? v) => v != null && OchoDigitos().IsMatch(v);
    public static bool EsUbigeo(string? v) => v != null && SeisDigitos().IsMatch(v);

    /// <summary>RUC: 11 dígitos, prefijo válido y dígito verificador (módulo 11), igual que el frontend.</summary>
    public static bool EsRuc(string? ruc)
    {
        if (ruc == null || !Ruc().IsMatch(ruc)) return false;
        int[] pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        var dv = 11 - pesos.Select((p, i) => p * (ruc[i] - '0')).Sum() % 11;
        return dv % 10 == ruc[10] - '0';
    }
    public static bool EsDocumento(TipoDocumentoIdentidad? tipo, string? numero) => tipo switch
    {
        TipoDocumentoIdentidad.DNI => EsCodigoRenipress(numero), // también son 8 dígitos
        TipoDocumentoIdentidad.RUC => EsRuc(numero),
        TipoDocumentoIdentidad.CE => numero != null && Ce().IsMatch(numero),
        _ => false,
    };
    public static bool EsContrasenaSegura(string? p) => p is { Length: >= 8 and <= 128 } && p.Any(char.IsUpper) && p.Any(char.IsLower) && p.Any(char.IsDigit) && p.Any(c => !char.IsLetterOrDigit(c));

    public static List<DatosObservacion> Observaciones(List<ObservacionCrear>? obs)
    {
        var v = new Validador();
        var lista = obs ?? [];
        for (var i = 0; i < lista.Count; i++)
            v.Texto(lista[i].Descripcion, 1000, $"observaciones[{i}].descripcion", "La descripción de la observación es obligatoria.")
             .Si(lista[i].Severidad == null, $"observaciones[{i}].severidad", "Indique la severidad.")
             .Si(lista[i].PlazoDias is < 1 or > 365, $"observaciones[{i}].plazoDias", "El plazo debe estar entre 1 y 365 días.");
        v.Lanzar();
        return lista.Select(o => new DatosObservacion(o.Descripcion!.Trim(), o.Severidad!.Value, o.PlazoDias)).ToList();
    }

    [GeneratedRegex(@"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")] private static partial Regex Correo();
    [GeneratedRegex("^[0-9]{8}$")] private static partial Regex OchoDigitos();
    [GeneratedRegex("^[0-9]{6}$")] private static partial Regex SeisDigitos();
    [GeneratedRegex("^(10|15|16|17|20)[0-9]{9}$")] private static partial Regex Ruc();
    [GeneratedRegex("^[A-Za-z0-9]{8,12}$")] private static partial Regex Ce();
}
