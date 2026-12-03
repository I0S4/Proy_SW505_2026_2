using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Patrones;

/// <summary>Patrón Strategy: lo que cambia entre autorización inicial, renovación y modificación.</summary>
public interface IProcedimiento
{
    CodigoTipoSolicitud Codigo { get; }
    /// <summary>Devuelve la autorización anterior si el procedimiento la necesita.</summary>
    Task<int?> ValidarAsync(Establecimiento est, int? idAutorizacionAnterior);
    Task AlAprobarAsync(Solicitud x);
}

public abstract class ProcedimientoBase(CodigoTipoSolicitud codigo) : IProcedimiento
{
    public CodigoTipoSolicitud Codigo { get; } = codigo;
    public virtual Task<int?> ValidarAsync(Establecimiento est, int? idAutorizacionAnterior) => Task.FromResult<int?>(null);
    public virtual Task AlAprobarAsync(Solicitud x) => Task.CompletedTask;
}

public sealed class ProcedimientoInicial() : ProcedimientoBase(CodigoTipoSolicitud.INICIAL);
public sealed class ProcedimientoModificacion() : ProcedimientoBase(CodigoTipoSolicitud.MODIFICACION);

/// <summary>RF-12 / CUS-17: se vincula a la autorización anterior y la deja sin efecto al aprobarse.</summary>
public sealed class ProcedimientoRenovacion(IAutorizacionRepositorio autorizaciones) : ProcedimientoBase(CodigoTipoSolicitud.RENOVACION)
{
    public override async Task<int?> ValidarAsync(Establecimiento est, int? idAutorizacionAnterior)
    {
        var anterior = idAutorizacionAnterior is { } id ? await autorizaciones.PorIdAsync(id) : null;
        if (anterior == null || anterior.IdEstablecimiento != est.IdEstablecimiento)
            throw new ValidacionException("Seleccione la autorización anterior que desea renovar.",
                new Dictionary<string, string[]> { ["idAutorizacionAnterior"] = ["Obligatorio para renovación."] });
        if (anterior.SinEfecto) throw new ReglaNegocioException("La autorización seleccionada ya no tiene efecto.");
        return anterior.IdAutorizacion;
    }

    public override async Task AlAprobarAsync(Solicitud x)
    {
        if (x.IdAutorizacionAnterior is { } id && await autorizaciones.PorIdAsync(id) is { } anterior) anterior.SinEfecto = true;
    }
}

/// <summary>Patrón Factory: elige la estrategia según el tipo de solicitud.</summary>
public sealed class FabricaProcedimientos(IEnumerable<IProcedimiento> procedimientos)
{
    public IProcedimiento Obtener(CodigoTipoSolicitud codigo) => procedimientos.First(p => p.Codigo == codigo);
}
