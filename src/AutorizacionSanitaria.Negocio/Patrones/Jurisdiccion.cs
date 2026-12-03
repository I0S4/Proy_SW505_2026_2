using System.Globalization;
namespace AutorizacionSanitaria.Negocio.Patrones;

/// <summary>Patrón Chain of Responsibility: cada regla decide o pasa a la siguiente (RF-03).</summary>
public abstract class ReglaJurisdiccion
{
    private ReglaJurisdiccion? _siguiente;
    public ReglaJurisdiccion Luego(ReglaJurisdiccion siguiente) => _siguiente = siguiente;
    public string Resolver(string departamento, string provincia) =>
        Decidir(departamento.Trim().ToUpperInvariant(), provincia.Trim().ToUpperInvariant())
        ?? _siguiente?.Resolver(departamento, provincia)
        ?? "MINSA";
    protected abstract string? Decidir(string departamento, string provincia);
    protected static string Titulo(string t) => CultureInfo.InvariantCulture.TextInfo.ToTitleCase(t.ToLowerInvariant());
}

public sealed class ReglaLimaMetropolitana : ReglaJurisdiccion
{
    protected override string? Decidir(string d, string p) => d == "LIMA" && p == "LIMA" ? "DIRIS Lima Centro" : null;
}
public sealed class ReglaGeresa : ReglaJurisdiccion
{
    private static readonly HashSet<string> Geresas = ["AREQUIPA", "LA LIBERTAD", "LAMBAYEQUE", "CUSCO", "LORETO"];
    protected override string? Decidir(string d, string p) => Geresas.Contains(d) ? $"GERESA {Titulo(d)}" : null;
}
public sealed class ReglaDiresa : ReglaJurisdiccion
{
    protected override string? Decidir(string d, string p) => d.Length > 0 ? $"DIRESA {Titulo(d)}" : null;
}

public sealed class AsignadorAutoridad
{
    private readonly ReglaJurisdiccion _cadena = new ReglaLimaMetropolitana();
    public AsignadorAutoridad() => _cadena.Luego(new ReglaGeresa()).Luego(new ReglaDiresa());
    public string Para(string departamento, string provincia) => _cadena.Resolver(departamento, provincia);
}
