using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Dominio.Estados;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Patrones;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M5 · CUS-10 y CUS-11 · RF-20 a RF-24. La lista y los hallazgos van a MongoDB.</summary>
public sealed class InspeccionServicio(ISolicitudRepositorio solicitudes, IUsuarioRepositorio usuarios, IActaRepositorio actas, GestorArchivos archivos, Confirmador confirmador, Acceso acceso)
{
    public async Task<List<InspeccionDto>> MiasAsync()
    {
        var id = acceso.Usuario.Id;
        var pares = (await solicitudes.DeInspectorAsync(id)).SelectMany(x => x.Inspecciones.Where(i => i.Inspectores.Any(u => u.Id == id)).Select(i => (x, i))).ToList();
        var listas = await actas.PorIdsAsync(pares.Select(p => p.i.IdActa).ToList());
        return pares.OrderBy(p => p.i.FechaProgramada).Select(p => p.i.ADto(p.x, listas.GetValueOrDefault(p.i.IdActa))).ToList();
    }

    public async Task<InspeccionDto> ObtenerAsync(int id)
    {
        var (x, i) = await acceso.InspeccionAsync(id);
        var u = acceso.Usuario;
        if (u.Roles.All(r => r.Rol is Rol.Inspector or Rol.Titular)) acceso.ExigirInspectorAsignado(i);
        return await DtoAsync(x, i);
    }
    private async Task<InspeccionDto> DtoAsync(Solicitud x, Inspeccion i) => i.ADto(x, (await actas.PorIdsAsync([i.IdActa])).GetValueOrDefault(i.IdActa));

    public async Task<InspeccionDto> ProgramarAsync(int idSolicitud, ProgramarInspeccionRequest b)
    {
        var x = await acceso.ExpedienteAsync(idSolicitud);
        acceso.ExigirEvaluadorAsignado(x);
        x.Comprobar(Operacion.ProgramarInspeccion);
        var ids = (b.IdInspectores ?? []).Distinct().ToList();
        var inspectores = new List<Usuario>();
        foreach (var id in ids)
            if (await usuarios.PorIdAsync(id) is { Activo: true } u && u.Tiene(Rol.Inspector)) inspectores.Add(u);
        new Validador().Si(b.IdSede != null && b.IdSede != x.IdSede, "idSede", "La sede no corresponde al expediente.")
            .Si(!EsFutura(b.FechaProgramada), "fechaProgramada", "La fecha debe ser futura.")
            .Si(ids.Count == 0 || inspectores.Count != ids.Count, "idInspectores", "Seleccione al menos un inspector válido.").Lanzar();

        var acta = new ActaInspeccion
        {
            NumeroExpediente = x.NumeroExpediente, TipoEstablecimiento = x.Establecimiento.Tipo.NombreTipo, Categoria = x.Establecimiento.Tipo.Categoria.NombreCategoria,
            ListaVerificacion = ConstructorListaVerificacion.Para(x.Establecimiento),
        };
        await actas.CrearAsync(acta);
        var i = new Inspeccion
        {
            IdEstablecimiento = x.IdEstablecimiento, FechaProgramada = b.FechaProgramada!.Value.UtcDateTime, Inspectores = inspectores, IdActa = acta.Id,
            TipoInspeccion = b.TipoInspeccion ?? (x.Inspecciones.Any(y => y.Estado == EstadoInspeccion.Realizada) ? TipoInspeccion.Verificacion : TipoInspeccion.Inicial),
        };
        x.ProgramarInspeccion(acceso.Accion, i);
        await confirmador.GuardarAsync(x);
        return i.ADto(x, acta);
    }
    private bool EsFutura(DateTimeOffset? f) => f is { } v && v.UtcDateTime > acceso.Ahora;

    public async Task<InspeccionDto> ReprogramarAsync(int id, ReprogramarRequest b)
    {
        var (x, i) = await acceso.InspeccionAsync(id);
        acceso.ExigirEvaluadorAsignado(x);
        new Validador().Texto(b.Motivo, 500, "motivo", "Indique el motivo.").Si(!EsFutura(b.FechaProgramada), "fechaProgramada", "La fecha debe ser futura.").Lanzar();
        x.ReprogramarInspeccion(acceso.Accion, i, b.FechaProgramada!.Value.UtcDateTime, b.Motivo!.Trim());
        await confirmador.GuardarAsync(x);
        return await DtoAsync(x, i);
    }

    public async Task<InspeccionDto> CancelarAsync(int id, MotivoRequest b)
    {
        var (x, i) = await acceso.InspeccionAsync(id);
        acceso.ExigirEvaluadorAsignado(x);
        new Validador().Texto(b.Motivo, 400, "motivo", "Indique el motivo.").Lanzar();
        x.CancelarInspeccion(acceso.Accion, i, b.Motivo!.Trim());
        await confirmador.GuardarAsync(x);
        return await DtoAsync(x, i);
    }

    public async Task<InspeccionDto> NoRealizadaAsync(int id, MotivoRequest b)
    {
        var (x, i) = await acceso.InspeccionAsync(id);
        acceso.ExigirInspectorAsignado(i);
        new Validador().Texto(b.Motivo, 500, "motivo", "Indique por qué no se pudo realizar.").Lanzar();
        x.InspeccionNoRealizada(acceso.Accion, i, b.Motivo!.Trim());
        await confirmador.GuardarAsync(x);
        return await DtoAsync(x, i);
    }

    public async Task<InspeccionDto> ResultadoAsync(int id, ResultadoInspeccionRequest b, IReadOnlyList<ArchivoSubido> subidos)
    {
        var (x, i) = await acceso.InspeccionAsync(id);
        acceso.ExigirInspectorAsignado(i);
        x.Comprobar(Operacion.RegistrarInspeccion);
        if (!i.Pendiente) throw new ReglaNegocioException("La inspección no está pendiente.");
        var acta = (await actas.PorIdsAsync([i.IdActa])).GetValueOrDefault(i.IdActa) ?? throw new NoEncontradoException("No se encontró la lista de verificación.");
        var respuestas = (b.Respuestas ?? []).Where(r => r is { IdItem: not null, Respuesta: not null }).DistinctBy(r => r.IdItem).ToDictionary(r => r.IdItem!);
        var sinResponder = acta.ListaVerificacion.Count(it => !respuestas.ContainsKey(it.IdItem));
        new Validador().Si(sinResponder > 0, "respuestas", $"Faltan responder {sinResponder} ítem(s) de la lista.")
            .Si(b.Conclusion == null, "conclusion", "Indique la conclusión.").Si(subidos.Count == 0, "archivos", "Adjunte el acta de inspección.").Lanzar();
        var hallazgos = Validador.Observaciones(b.Hallazgos);
        if (b.Conclusion != ConclusionInspeccion.Conforme && hallazgos.Count == 0) throw new ValidacionException("Registre los hallazgos que sustentan la conclusión.");
        foreach (var f in subidos) await archivos.ValidarAsync(f, GestorArchivos.FormatosEvidencia);

        var a = acceso.Accion;
        foreach (var it in acta.ListaVerificacion) (it.Respuesta, it.Comentario) = (respuestas[it.IdItem].Respuesta, respuestas[it.IdItem].Comentario);
        acta.Hallazgos = hallazgos.Select(h => new HallazgoActa { Descripcion = h.Descripcion, Severidad = h.Severidad, PlazoDias = h.PlazoDias }).ToList();
        (acta.Conclusion, acta.FechaResultado) = (b.Conclusion, a.Ahora);

        foreach (var f in subidos)
        {
            var doc = await archivos.GuardarAsync(f, new Documento
            {
                Origen = OrigenDocumento.Inspeccion, TipoDocumento = GestorArchivos.EsImagen(f.Nombre) ? "Fotografía" : "Acta", Emisor = a.Actor.Nombre, FechaEmision = a.Hoy,
            }, a.Ahora);
            x.Documentos.Add(doc);
            i.Evidencias.Add(doc);
        }
        x.RegistrarInspeccion(a, i, b.Conclusion!.Value, hallazgos);
        // MongoDB primero: si SQL fallara, la inspección sigue pendiente y al reintentar el acta se reescribe.
        await actas.ReemplazarAsync(acta);
        await confirmador.GuardarAsync(x);
        return i.ADto(x, acta);
    }
}
