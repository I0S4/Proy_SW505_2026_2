using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M4 · RF-17 a RF-19.</summary>
public sealed class DocumentoServicio(ISolicitudRepositorio solicitudes, IAlmacenArchivos almacen, Confirmador confirmador, Acceso acceso)
{
    public async Task<EnlaceDescarga> DescargarAsync(int id)
    {
        var (_, d) = await acceso.DocumentoAsync(id);
        confirmador.Auditar("DESCARGAR", "Documento", () => id);
        await confirmador.GuardarAsync();
        var (url, expira) = almacen.CrearEnlace(d.ClaveArchivo, d.NombreArchivo);
        return new EnlaceDescarga(url, expira);
    }

    public async Task<List<DocumentoDto>> VersionesAsync(int id)
    {
        var (x, d) = await acceso.DocumentoAsync(id);
        return d.IdRequisito == null ? [d.ADto()] : x.Documentos.Where(y => y.IdRequisito == d.IdRequisito).OrderByDescending(y => y.Version).Select(y => y.ADto()).ToList();
    }

    public async Task<List<AlertaDocumento>> AlertasAsync(int dias)
    {
        var hoy = acceso.Hoy;
        var lista = await solicitudes.DocumentosPorVencerAsync(hoy.AddDays(Math.Clamp(dias, 0, 3650)), await acceso.FiltroTitularAsync());
        return lista.Select(t => new AlertaDocumento(t.Doc.IdDocumento, t.Doc.NombreArchivo, t.Doc.NombreRequisito, t.Expediente, t.Establecimiento, t.Doc.FechaVencimiento!.Value,
            t.Doc.FechaVencimiento.Value.DayNumber - hoy.DayNumber)).OrderBy(a => a.DiasParaVencer).ToList();
    }
}
