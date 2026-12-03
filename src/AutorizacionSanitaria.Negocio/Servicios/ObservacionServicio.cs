using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Dominio.Estados;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Patrones;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M6 · CUS-13 y CUS-14 · RF-17, RF-26, RF-27.</summary>
public sealed class ObservacionServicio(GestorArchivos archivos, Confirmador confirmador, Acceso acceso)
{
    public async Task<ObservacionDto> SubsanarAsync(string codigo, SubsanacionRequest b, IReadOnlyList<ArchivoSubido> subidos)
    {
        var (x, o) = await acceso.ObservacionAsync(codigo);
        await acceso.EstablecimientoPropioAsync(x.IdEstablecimiento);
        x.Comprobar(Operacion.Subsanar);
        if (!o.EsperaAlTitular) throw new ReglaNegocioException("La observación ya fue subsanada.");
        new Validador().Texto(b.Comentario, 2000, "comentario", "Describa cómo subsanó la observación.").Si(subidos.Count == 0, "archivos", "Adjunte al menos una evidencia.").Lanzar();
        var req = b.ReemplazaIdRequisito is { } idReq
            ? x.Requisitos.FirstOrDefault(r => r.IdRequisito == idReq)?.Requisito ?? throw new ValidacionException("El requisito a reemplazar no pertenece al expediente.")
            : null;
        for (var n = 0; n < subidos.Count; n++) await archivos.ValidarAsync(subidos[n], n == 0 && req != null ? req.Formatos : GestorArchivos.FormatosEvidencia);

        var a = acceso.Accion;
        var evidencias = new List<Documento>();
        for (var n = 0; n < subidos.Count; n++)
        {
            var doc = n == 0 && req != null ? NuevaVersion(x, req, a)
                : new Documento { Origen = OrigenDocumento.Subsanacion, TipoDocumento = "Evidencia", Emisor = a.Actor.Nombre, FechaEmision = a.Hoy, Vigente = false };
            evidencias.Add(await archivos.GuardarAsync(subidos[n], doc, a.Ahora));
        }
        x.Documentos.AddRange(evidencias);
        x.Subsanar(a, o, b.Comentario!.Trim(), evidencias);
        await confirmador.GuardarAsync(x);
        return o.ADto();
    }

    /// <summary>RF-17: la versión anterior se conserva pero deja de ser la vigente.</summary>
    private static Documento NuevaVersion(Solicitud x, Requisito req, Accion a)
    {
        var previas = x.Documentos.Where(d => d.IdRequisito == req.IdRequisito).ToList();
        var ultima = previas.FirstOrDefault(d => d.Vigente);
        foreach (var d in previas) d.Vigente = false;
        return new Documento
        {
            Origen = OrigenDocumento.Subsanacion, IdRequisito = req.IdRequisito, NombreRequisito = req.NombreRequisito, TipoDocumento = ultima?.TipoDocumento ?? "Otro", Emisor = ultima?.Emisor,
            FechaEmision = a.Hoy, FechaVencimiento = ultima?.FechaVencimiento, Version = previas.Select(d => d.Version).DefaultIfEmpty(0).Max() + 1,
        };
    }

    public async Task<ObservacionDto> VerificarAsync(string codigo, VerificacionRequest b)
    {
        var (x, o) = await acceso.ObservacionAsync(codigo);
        var u = acceso.Usuario;
        var esEvaluador = u.Tiene(Rol.Evaluador) && x.IdEvaluador == u.Id;
        var esInspector = u.Tiene(Rol.Inspector) && o.Origen == OrigenObservacion.Inspeccion && x.Inspecciones.Any(i => i.Inspectores.Any(p => p.Id == u.Id));
        if (!esEvaluador && !esInspector) throw new AccesoDenegadoException("No le corresponde verificar esta observación.");
        new Validador().Si(b.Resultado == null, "resultado", "Indique el resultado.").Texto(b.Comentario, 1000, "comentario", "Indique el sustento de la verificación.").Lanzar();
        x.VerificarSubsanacion(acceso.Accion, o, b.Resultado!.Value, b.Comentario!.Trim());
        await confirmador.GuardarAsync(x);
        return o.ADto();
    }
}
