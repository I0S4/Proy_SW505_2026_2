using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Patrones;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M2 · CUS-06 y CUS-17 · RF-07, RF-08, RF-12, RF-15, RF-16.</summary>
public sealed class SolicitudServicio(ICatalogoRepositorio catalogo, ISolicitudRepositorio solicitudes, FabricaProcedimientos procedimientos, GestorArchivos archivos,
    IUnidadDeTrabajo uow, Confirmador confirmador, Acceso acceso)
{
    public async Task<SolicitudCreada> RegistrarAsync(SolicitudCrear b, IReadOnlyList<ArchivoSubido> subidos)
    {
        var est = await acceso.EstablecimientoPropioAsync(b.IdEstablecimiento);
        var sede = est.Sedes.FirstOrDefault(s => s.IdSede == b.IdSede);
        var ts = await catalogo.TipoSolicitudAsync(b.IdTipoSolicitud);
        new Validador().Si(sede == null, "idSede", "Seleccione una sede del establecimiento.").Si(ts == null, "idTipoSolicitud", "Seleccione el procedimiento.").Lanzar();
        var anterior = await procedimientos.Obtener(ts!.Codigo).ValidarAsync(est, b.IdAutorizacionAnterior);
        if (await solicitudes.EnTramitePorSedeAsync(sede!.IdSede) is { } enCurso)
            throw new ReglaNegocioException($"La sede ya tiene el expediente {enCurso.NumeroExpediente} en trámite.");

        var requisitos = await catalogo.RequisitosVigentesAsync(est.IdTipoEst, ts.IdTipoSolicitud);
        var metas = b.Documentos ?? [];
        await ValidarDocumentosAsync(requisitos, metas, subidos);

        // Con todo validado recién se guardan los archivos.
        var a = acceso.Accion;
        var x = new Solicitud
        {
            NumeroExpediente = $"EXP-{a.Hoy.Year}-{await uow.SiguienteAsync(Secuencia.Expediente):D6}",
            Establecimiento = est, IdEstablecimiento = est.IdEstablecimiento, Sede = sede, IdSede = sede.IdSede, TipoSolicitud = ts, IdTipoSolicitud = ts.IdTipoSolicitud,
            IdAutorizacionAnterior = anterior, IdUsuarioSolicitante = a.Actor.Id, FechaPresentacion = a.Ahora, FechaVencimientoPlazo = a.Hoy.AddDays(ts.PlazoLegal),
            VersionCatalogo = await catalogo.VersionActualAsync(),
            Requisitos = requisitos.Select(r => new SolicitudRequisito { Requisito = r, IdRequisito = r.IdRequisito }).ToList(),
        };
        for (var i = 0; i < metas.Count; i++)
        {
            var m = metas[i];
            var req = requisitos.First(r => r.IdRequisito == m.IdRequisito);
            x.Documentos.Add(await archivos.GuardarAsync(subidos[i], new Documento
            {
                Origen = OrigenDocumento.Solicitud, IdRequisito = req.IdRequisito, NombreRequisito = req.NombreRequisito, TipoDocumento = m.TipoDocumento!.Trim(),
                Emisor = m.Emisor!.Trim(), FechaEmision = m.FechaEmision, FechaVencimiento = m.FechaVencimiento,
            }, a.Ahora));
        }
        x.Registrar(a);
        uow.Agregar(x);
        await confirmador.GuardarAsync(x);
        return new SolicitudCreada(x.IdSolicitud, x.NumeroExpediente, x.Estado);
    }

    private async Task ValidarDocumentosAsync(List<Requisito> requisitos, List<DocumentoMeta> metas, IReadOnlyList<ArchivoSubido> subidos)
    {
        if (metas.Count != subidos.Count) throw new ValidacionException("Cada documento debe tener su archivo adjunto.");
        var faltan = requisitos.Where(r => r.Obligatorio && metas.All(m => m.IdRequisito != r.IdRequisito)).Select(r => r.NombreRequisito).ToList();
        if (faltan.Count > 0)
            throw new ValidacionException($"Falta adjuntar: {string.Join("; ", faltan)}.", new Dictionary<string, string[]> { ["documentos"] = faltan.Select(f => $"Falta: {f}").ToArray() });
        if (metas.DistinctBy(m => m.IdRequisito).Count() != metas.Count) throw new ValidacionException("Adjunte un solo archivo por requisito.");
        for (var i = 0; i < metas.Count; i++)
        {
            var m = metas[i];
            var req = requisitos.FirstOrDefault(r => r.IdRequisito == m.IdRequisito) ?? throw new ValidacionException("Un documento no corresponde a los requisitos del procedimiento.");
            new Validador()
                .Texto(m.TipoDocumento, 50, $"documentos[{i}].tipoDocumento", $"Indique el tipo de documento de: {req.NombreRequisito}.")
                .Texto(m.Emisor, 150, $"documentos[{i}].emisor", $"Indique el emisor de: {req.NombreRequisito}.")
                .Si(m.FechaEmision == null, $"documentos[{i}].fechaEmision", $"Indique la fecha de emisión de: {req.NombreRequisito}.")
                .Si(req.TieneVigencia && m.FechaVencimiento == null, $"documentos[{i}].fechaVencimiento", $"Indique la fecha de vencimiento de: {req.NombreRequisito}.").Lanzar();
            await archivos.ValidarAsync(subidos[i], req.Formatos);
        }
    }

    public async Task<List<ExpedienteResumen>> MiasAsync()
    {
        if (await acceso.TitularAsync() is not { } t) return [];
        var lista = await solicitudes.ListarAsync(x => x.Establecimiento.IdTitular == t.IdTitular);
        return lista.OrderByDescending(x => x.IdSolicitud).Select(x => x.AResumen(acceso.Hoy)).ToList();
    }
}
