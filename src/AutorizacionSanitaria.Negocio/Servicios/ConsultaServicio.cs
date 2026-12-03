using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M9, bitácora y reportes · CUS-21 a CUS-23.</summary>
public sealed class ConsultaServicio(IEstablecimientoRepositorio establecimientos, ISolicitudRepositorio solicitudes, ICatalogoRepositorio catalogo, IBitacoraRepositorio bitacora, IReloj reloj)
{
    public async Task<List<EstablecimientoPublico>> PublicoAsync(FiltroPublico f)
    {
        f = new FiltroPublico(Limpio(f.Nombre), Limpio(f.Ruc), Limpio(f.Distrito), Limpio(f.NumeroAutorizacion));
        if (f is { Nombre: null, Ruc: null, Distrito: null, NumeroAutorizacion: null }) throw new ValidacionException("Ingrese al menos un criterio de búsqueda.");
        return (await establecimientos.BuscarPublicoAsync(f)).Select(t =>
        {
            var estado = t.Aut?.EstadoEn(reloj.Hoy);
            return new EstablecimientoPublico(t.Est.NombreEstablecimiento, t.Sede.Direccion, t.Sede.Distrito, t.Sede.Provincia, t.Sede.Departamento, t.Est.Tipo.Categoria.NombreCategoria, t.Est.Tipo.NombreTipo,
                t.Aut?.NumeroAutorizacion, estado?.ToString() ?? "SinAutorizacion", t.Aut?.FechaVencimiento,
                estado is EstadoAutorizacion.Vigente or EstadoAutorizacion.PorVencer ? t.Aut!.ServiciosAutorizados : []);
        }).ToList();
    }
    private static string? Limpio(string? t) => string.IsNullOrWhiteSpace(t) ? null : t.Trim();

    public async Task<Pagina<RegistroBitacoraDto>> BitacoraAsync(string? usuario, string? accion, DateOnly? desde, DateOnly? hasta, int pagina, int tamano)
    {
        (pagina, tamano) = (Math.Max(1, pagina), Math.Clamp(tamano, 1, 100));
        var (items, total) = await bitacora.BuscarAsync(new(Limpio(usuario), Limpio(accion)?.ToUpperInvariant(), Inicio(desde), Inicio(hasta?.AddDays(1)), pagina, tamano));
        return new(items.Select(b => new RegistroBitacoraDto(b.Id, b.Fecha, b.Usuario, b.Accion, b.Entidad, b.IdEntidad, b.Detalle, b.Ip)).ToList(), total, pagina, tamano);
    }

    /// <summary>Medianoche de Lima (UTC-5) expresada en UTC.</summary>
    private static DateTime? Inicio(DateOnly? d) => d?.ToDateTime(new TimeOnly(5, 0), DateTimeKind.Utc);

    private Task<List<Solicitud>> EnRangoAsync(DateOnly? desde, DateOnly? hasta)
    {
        DateTime min = Inicio(desde) ?? DateTime.MinValue, max = Inicio(hasta?.AddDays(1)) ?? DateTime.MaxValue;
        return solicitudes.ListarAsync(x => x.FechaPresentacion >= min && x.FechaPresentacion < max);
    }

    public async Task<List<ConteoReporte>> PorEstadoAsync(DateOnly? desde, DateOnly? hasta) =>
        (await EnRangoAsync(desde, hasta)).GroupBy(x => x.Estado).Select(g => new ConteoReporte(g.Key.ToString(), g.Count())).ToList();

    public async Task<List<ConteoReporte>> PorJurisdiccionAsync(DateOnly? desde, DateOnly? hasta) =>
        (await EnRangoAsync(desde, hasta)).GroupBy(x => x.Sede.AutoridadCompetente).Select(g => new ConteoReporte(g.Key, g.Count())).OrderByDescending(c => c.Cantidad).ToList();

    public async Task<List<TiempoAtencion>> TiemposAsync(DateOnly? desde, DateOnly? hasta)
    {
        var resueltos = (await EnRangoAsync(desde, hasta)).Where(x => x.Decision != null).ToLookup(x => x.IdTipoSolicitud);
        return (await catalogo.TiposSolicitudAsync()).Select(ts =>
        {
            var dias = resueltos[ts.IdTipoSolicitud].Select(x => Math.Max(0, (int)(x.Decision!.Fecha - x.FechaPresentacion).TotalDays)).ToList();
            return new TiempoAtencion(ts.Nombre, dias.Count, dias.Count > 0 ? Math.Round(dias.Average(), 1) : 0, dias.DefaultIfEmpty(0).Max(), dias.Count(d => d <= ts.PlazoLegal));
        }).ToList();
    }
}
