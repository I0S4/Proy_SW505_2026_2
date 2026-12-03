using AutorizacionSanitaria.Dominio.Entidades;
using E = AutorizacionSanitaria.Dominio.EstadoExpediente;
namespace AutorizacionSanitaria.Dominio.Estados;

/// <summary>Patrones Factory y Flyweight: un único objeto por estado, porque no guardan datos.</summary>
public static class FabricaEstados
{
    private static readonly Dictionary<E, IEstadoExpediente> Estados = new IEstadoExpediente[]
    {
        new EstadoRegistrado(), new EstadoEnRevision(), new EstadoAdmitido(), new EstadoEnEvaluacion(), new EstadoObservado(),
        new EstadoSubsanado(), new EstadoInspeccionProgramada(), new EstadoInspeccionado(), new EstadoEnDecision(),
        new EstadoCerrado(E.Aprobado, "Aprobado"), new EstadoCerrado(E.Denegado, "Denegado"),
    }.ToDictionary(e => e.Codigo);

    public static IEstadoExpediente Obtener(E estado) => Estados[estado];
}

public sealed class EstadoRegistrado() : EstadoBase(E.Registrado, "Registrado")
{
    public override void Recibir(Solicitud x, Accion a) => x.CambiarEstado(E.EnRevisionAdmisibilidad, a, "Recibido por mesa de partes");
}

public sealed class EstadoEnRevision() : EstadoBase(E.EnRevisionAdmisibilidad, "En revisión de admisibilidad")
{
    public override void Admitir(Solicitud x, Accion a, string motivo)
    {
        foreach (var o in x.Observaciones.Where(o => o.Origen == OrigenObservacion.Admisibilidad && o.Abierta))
            o.Verificar(ResultadoVerificacion.Levantada, "Admitido por mesa de partes", a);
        x.CambiarEstado(E.Admitido, a, motivo);
        x.Notificar($"Expediente {x.NumeroExpediente} admitido");
    }

    public override void ObservarAdmisibilidad(Solicitud x, Accion a, string motivo, IReadOnlyList<DatosObservacion> obs)
    {
        x.AgregarObservaciones(a, OrigenObservacion.Admisibilidad, obs);
        x.CambiarEstado(E.Observado, a, motivo);
        x.Notificar($"Expediente {x.NumeroExpediente} observado en admisibilidad");
    }
}

public sealed class EstadoAdmitido() : EstadoBase(E.Admitido, "Admitido")
{
    public override void Asignar(Solicitud x, Accion a, Usuario evaluador)
    {
        x.Evaluador = evaluador;
        x.IdEvaluador = evaluador.Id;
        x.CambiarEstado(E.EnEvaluacion, a, $"Asignado a {evaluador.Nombre}");
    }
}

public sealed class EstadoEnEvaluacion() : EstadoBase(E.EnEvaluacion, "En evaluación", Operacion.EvaluarDocumentos, Operacion.ProgramarInspeccion)
{
    public override void EvaluarDocumentos(Solicitud x, Accion a, IReadOnlyList<EvaluacionDocumento> docs, IReadOnlyList<DatosObservacion> obs)
    {
        foreach (var d in docs) (d.Documento.Conforme, d.Documento.ComentarioEvaluacion) = (d.Conforme, d.Comentario);
        x.Auditar("EVALUAR_DOCUMENTOS", $"{docs.Count(d => !d.Conforme)} no conforme(s)");
        if (obs.Count == 0) return;
        x.AgregarObservaciones(a, OrigenObservacion.Documental, obs);
        x.CambiarEstado(E.Observado, a, $"{obs.Count} observación(es) documental(es)");
        x.Notificar($"Observaciones en el expediente {x.NumeroExpediente}");
    }
}

public sealed class EstadoObservado() : EstadoBase(E.Observado, "Observado", Operacion.Subsanar)
{
    public override void Subsanar(Solicitud x, Accion a, Observacion o, string comentario, IReadOnlyList<Documento> evidencias)
    {
        if (!o.EsperaAlTitular) throw new ReglaNegocioException("La observación ya fue subsanada.");
        o.Estado = EstadoObservacion.Subsanada;
        (o.SubsanacionComentario, o.SubsanacionFecha) = (comentario, a.Ahora);
        o.Evidencias.AddRange(evidencias);
        x.Auditar("SUBSANAR", "Observacion", () => o.Codigo, $"{evidencias.Count} evidencia(s)");
        if (x.Observaciones.Any(y => y.EsperaAlTitular)) return;
        var soloAdmisibilidad = x.Observaciones.Where(y => y.Estado == EstadoObservacion.Subsanada).All(y => y.Origen == OrigenObservacion.Admisibilidad);
        if (soloAdmisibilidad) x.CambiarEstado(E.EnRevisionAdmisibilidad, a, "Requisitos completados por el titular");
        else x.CambiarEstado(E.Subsanado, a, "El titular presentó la subsanación");
    }
}

public sealed class EstadoSubsanado() : EstadoBase(E.Subsanado, "Subsanado", Operacion.ProgramarInspeccion, Operacion.EmitirInforme);

public sealed class EstadoInspeccionProgramada() : EstadoBase(E.InspeccionProgramada, "Inspección programada", Operacion.RegistrarInspeccion)
{
    public override void ReprogramarInspeccion(Solicitud x, Accion a, Inspeccion i, DateTime fecha, string motivo)
    {
        if (!i.Modificable) throw new ReglaNegocioException("La inspección ya no se puede reprogramar.");
        (i.FechaProgramada, i.Estado, i.Motivo, i.FechaNotificacion) = (fecha, EstadoInspeccion.Reprogramada, motivo, a.Ahora);
        x.Auditar("REPROGRAMAR", "Inspeccion", () => i.IdInspeccion);
        x.Notificar($"Inspección reprogramada – {x.NumeroExpediente}", $"Nueva fecha de inspección: {HoraLima(fecha)} (hora de Lima).");
    }

    public override void CancelarInspeccion(Solicitud x, Accion a, Inspeccion i, string motivo)
    {
        if (!i.Modificable) throw new ReglaNegocioException("La inspección ya no se puede cancelar.");
        (i.Estado, i.Motivo) = (EstadoInspeccion.Cancelada, motivo);
        x.Auditar("CANCELAR", "Inspeccion", () => i.IdInspeccion);
        x.CambiarEstado(E.EnEvaluacion, a, $"Inspección cancelada: {motivo}");
    }

    public override void InspeccionNoRealizada(Solicitud x, Accion a, Inspeccion i, string motivo)
    {
        ExigirPendiente(i);
        (i.Estado, i.Motivo) = (EstadoInspeccion.NoRealizada, motivo);
        x.Auditar("NO_REALIZADA", "Inspeccion", () => i.IdInspeccion);
    }

    public override void RegistrarInspeccion(Solicitud x, Accion a, Inspeccion i, ConclusionInspeccion c, IReadOnlyList<DatosObservacion> hallazgos)
    {
        ExigirPendiente(i);
        (i.Estado, i.Conclusion) = (EstadoInspeccion.Realizada, c);
        x.CambiarEstado(E.Inspeccionado, a, $"Inspección realizada: {c}");
        if (hallazgos.Count == 0) return;
        // CUS-11 6a → CUS-12
        x.AgregarObservaciones(a, OrigenObservacion.Inspeccion, hallazgos, i.IdActa);
        x.CambiarEstado(E.Observado, a, $"{hallazgos.Count} hallazgo(s) de inspección");
        x.Notificar($"Hallazgos de inspección – {x.NumeroExpediente}");
    }

    private static void ExigirPendiente(Inspeccion i)
    {
        if (!i.Pendiente) throw new ReglaNegocioException("La inspección no está pendiente.");
    }
}

public sealed class EstadoInspeccionado() : EstadoBase(E.Inspeccionado, "Inspeccionado", Operacion.ProgramarInspeccion, Operacion.EmitirInforme);

public sealed class EstadoEnDecision() : EstadoBase(E.EnDecision, "En decisión", Operacion.Decidir)
{
    public override void Decidir(Solicitud x, Accion a, Decision d)
    {
        if (d.Resultado == ResultadoDecision.Aprobado) x.ComprobarAprobable();
        x.Decision = d;
        x.CambiarEstado(d.Resultado == ResultadoDecision.Aprobado ? E.Aprobado : E.Denegado, a, $"Resolución {d.NumeroResolucion}");
        x.Notificar($"Decisión sobre el expediente {x.NumeroExpediente}: {d.Resultado}");
    }
}

public sealed class EstadoCerrado(E codigo, string etiqueta) : EstadoBase(codigo, etiqueta)
{
    public override bool EsFinal => true;
}
