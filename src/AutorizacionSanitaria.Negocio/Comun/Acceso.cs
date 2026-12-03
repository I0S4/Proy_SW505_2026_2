using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Comun;

/// <summary>Usuario actual y permisos sobre los datos (RNF-04): el titular solo ve lo suyo.</summary>
public sealed class Acceso(ISesion sesion, IReloj reloj, IEstablecimientoRepositorio establecimientos, ISolicitudRepositorio solicitudes)
{
    public Usuario Usuario => sesion.Usuario ?? throw new NoAutenticadoException("Su sesión expiró. Inicie sesión nuevamente.");
    public DateOnly Hoy => reloj.Hoy;
    public DateTime Ahora => reloj.Ahora;
    public Accion Accion => new(Usuario, reloj.Ahora, reloj.Hoy);

    public Task<Titular?> TitularAsync() => establecimientos.TitularDeUsuarioAsync(Usuario.Id);

    /// <summary>null = puede ver todo; -1 = titular que aún no se registra.</summary>
    public async Task<int?> FiltroTitularAsync() => Usuario.EsInterno ? null : (await TitularAsync())?.IdTitular ?? -1;

    private async Task ExigirAsync(int idTitular, string mensaje)
    {
        if (await FiltroTitularAsync() is { } propio && propio != idTitular) throw new AccesoDenegadoException(mensaje);
    }

    public async Task<Establecimiento> EstablecimientoAsync(int id)
    {
        var e = await establecimientos.PorIdAsync(id) ?? throw new NoEncontradoException("No se encontró el establecimiento.");
        await ExigirAsync(e.IdTitular, "No tiene acceso a este establecimiento.");
        return e;
    }

    /// <summary>Para modificar: exige ser el titular, aunque el usuario tenga además un rol interno.</summary>
    public async Task<Establecimiento> EstablecimientoPropioAsync(int id)
    {
        var e = await establecimientos.PorIdAsync(id) ?? throw new NoEncontradoException("No se encontró el establecimiento.");
        if ((await TitularAsync())?.IdTitular != e.IdTitular) throw new AccesoDenegadoException("No tiene acceso a este establecimiento.");
        return e;
    }

    public async Task<Solicitud> ExpedienteAsync(int id) => await ConAccesoAsync(await solicitudes.PorIdAsync(id), "No se encontró el expediente.");
    public async Task<(Solicitud, Documento)> DocumentoAsync(int id)
    {
        var x = await ConAccesoAsync(await solicitudes.PorDocumentoAsync(id), "No se encontró el documento.");
        return (x, x.Documentos.First(d => d.IdDocumento == id));
    }
    public async Task<(Solicitud, Inspeccion)> InspeccionAsync(int id)
    {
        var x = await ConAccesoAsync(await solicitudes.PorInspeccionAsync(id), "No se encontró la inspección.");
        return (x, x.Inspecciones.First(i => i.IdInspeccion == id));
    }
    public async Task<(Solicitud, Observacion)> ObservacionAsync(string codigo)
    {
        const string msg = "No se encontró la observación.";
        if (!codigo.StartsWith("OBS-") || !int.TryParse(codigo[4..], out var id)) throw new NoEncontradoException(msg);
        var x = await ConAccesoAsync(await solicitudes.PorObservacionAsync(id), msg);
        return (x, x.Observaciones.First(o => o.Id == id));
    }
    private async Task<Solicitud> ConAccesoAsync(Solicitud? x, string mensaje)
    {
        if (x == null) throw new NoEncontradoException(mensaje);
        await ExigirAsync(x.Establecimiento.IdTitular, "No tiene acceso a este expediente.");
        return x;
    }

    public void ExigirEvaluadorAsignado(Solicitud x)
    {
        if (x.IdEvaluador != Usuario.Id) throw new AccesoDenegadoException("El expediente está asignado a otro evaluador.");
    }
    public void ExigirInspectorAsignado(Inspeccion i)
    {
        if (i.Inspectores.All(u => u.Id != Usuario.Id)) throw new AccesoDenegadoException("La inspección está asignada a otro inspector.");
    }
}
