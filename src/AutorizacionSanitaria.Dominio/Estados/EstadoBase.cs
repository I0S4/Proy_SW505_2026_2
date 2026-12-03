using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Dominio.Estados;

public enum Operacion { EvaluarDocumentos, ProgramarInspeccion, RegistrarInspeccion, Subsanar, EmitirInforme, Decidir }

public interface IEstadoExpediente
{
    EstadoExpediente Codigo { get; }
    string Etiqueta { get; }
    bool EsFinal { get; }
    void Comprobar(Solicitud x, Operacion op);
    void Recibir(Solicitud x, Accion a);
    void Admitir(Solicitud x, Accion a, string motivo);
    void ObservarAdmisibilidad(Solicitud x, Accion a, string motivo, IReadOnlyList<DatosObservacion> obs);
    void Asignar(Solicitud x, Accion a, Usuario evaluador);
    void EvaluarDocumentos(Solicitud x, Accion a, IReadOnlyList<EvaluacionDocumento> docs, IReadOnlyList<DatosObservacion> obs);
    void ProgramarInspeccion(Solicitud x, Accion a, Inspeccion i);
    void ReprogramarInspeccion(Solicitud x, Accion a, Inspeccion i, DateTime fecha, string motivo);
    void CancelarInspeccion(Solicitud x, Accion a, Inspeccion i, string motivo);
    void InspeccionNoRealizada(Solicitud x, Accion a, Inspeccion i, string motivo);
    void RegistrarInspeccion(Solicitud x, Accion a, Inspeccion i, ConclusionInspeccion c, IReadOnlyList<DatosObservacion> hallazgos);
    void Subsanar(Solicitud x, Accion a, Observacion o, string comentario, IReadOnlyList<Documento> evidencias);
    void VerificarSubsanacion(Solicitud x, Accion a, Observacion o, ResultadoVerificacion r, string comentario);
    void EmitirInforme(Solicitud x, Accion a, InformeTecnico informe);
    void Decidir(Solicitud x, Accion a, Decision d);
}

/// <summary>Por defecto, un estado rechaza toda operación (409). Cada estado concreto habilita solo las suyas.</summary>
public abstract class EstadoBase(EstadoExpediente codigo, string etiqueta, params Operacion[] permitidas) : IEstadoExpediente
{
    public EstadoExpediente Codigo { get; } = codigo;
    public string Etiqueta { get; } = etiqueta;
    public virtual bool EsFinal => false;

    protected ReglaNegocioException Rechazo() => new($"El expediente está en estado \"{Etiqueta}\" y no admite esta operación.");

    public void Comprobar(Solicitud x, Operacion op)
    {
        if (!permitidas.Contains(op)) throw Rechazo();
        if (op == Operacion.ProgramarInspeccion) ValidarProgramable(x);
        if (op == Operacion.EmitirInforme) ValidarInforme(x);
    }

    public virtual void Recibir(Solicitud x, Accion a) => throw Rechazo();
    public virtual void Admitir(Solicitud x, Accion a, string motivo) => throw Rechazo();
    public virtual void ObservarAdmisibilidad(Solicitud x, Accion a, string motivo, IReadOnlyList<DatosObservacion> obs) => throw Rechazo();
    public virtual void Asignar(Solicitud x, Accion a, Usuario evaluador) => throw Rechazo();
    public virtual void EvaluarDocumentos(Solicitud x, Accion a, IReadOnlyList<EvaluacionDocumento> docs, IReadOnlyList<DatosObservacion> obs) => throw Rechazo();
    public virtual void ReprogramarInspeccion(Solicitud x, Accion a, Inspeccion i, DateTime fecha, string motivo) => throw Rechazo();
    public virtual void CancelarInspeccion(Solicitud x, Accion a, Inspeccion i, string motivo) => throw Rechazo();
    public virtual void InspeccionNoRealizada(Solicitud x, Accion a, Inspeccion i, string motivo) => throw Rechazo();
    public virtual void RegistrarInspeccion(Solicitud x, Accion a, Inspeccion i, ConclusionInspeccion c, IReadOnlyList<DatosObservacion> hallazgos) => throw Rechazo();
    public virtual void Subsanar(Solicitud x, Accion a, Observacion o, string comentario, IReadOnlyList<Documento> evidencias) => throw Rechazo();
    public virtual void Decidir(Solicitud x, Accion a, Decision d) => throw Rechazo();

    public void ProgramarInspeccion(Solicitud x, Accion a, Inspeccion i)
    {
        Comprobar(x, Operacion.ProgramarInspeccion);
        i.Estado = EstadoInspeccion.Programada;
        i.FechaNotificacion = a.Ahora;
        x.Inspecciones.Add(i);
        x.CambiarEstado(EstadoExpediente.InspeccionProgramada, a, $"Inspección para el {HoraLima(i.FechaProgramada)}");
        x.Notificar($"Inspección programada – {x.NumeroExpediente}", $"Se programó una inspección para el {HoraLima(i.FechaProgramada)} (hora de Lima).");
    }

    public void EmitirInforme(Solicitud x, Accion a, InformeTecnico informe)
    {
        Comprobar(x, Operacion.EmitirInforme);
        x.InformeTecnico = informe;
        x.CambiarEstado(EstadoExpediente.EnDecision, a, $"Informe técnico {informe.Conclusion.ToString().ToLowerInvariant()}");
    }

    // CUS-14: se puede verificar en cualquier estado que no sea final.
    public void VerificarSubsanacion(Solicitud x, Accion a, Observacion o, ResultadoVerificacion r, string comentario)
    {
        if (EsFinal) throw Rechazo();
        if (o.Estado != EstadoObservacion.Subsanada) throw new ReglaNegocioException("La observación no tiene una subsanación por verificar.");
        o.Verificar(r, comentario, a);
        x.Auditar("VERIFICAR_SUBSANACION", "Observacion", () => o.Codigo, r.ToString());
        if (r != ResultadoVerificacion.NoLevantada) return;
        if (Codigo != EstadoExpediente.Observado) x.CambiarEstado(EstadoExpediente.Observado, a, $"Observación {o.Codigo} no levantada");
        x.Notificar($"Observación no levantada – {x.NumeroExpediente}");
    }

    private static void ValidarProgramable(Solicitud x)
    {
        if (x.HayAbiertas) throw new ReglaNegocioException("Hay observaciones pendientes; no se puede programar la inspección.");
        if (x.Inspecciones.Any(i => i.Pendiente)) throw new ReglaNegocioException("Ya existe una inspección programada para este expediente.");
    }

    private static void ValidarInforme(Solicitud x)
    {
        if (x.HayAbiertas) throw new ReglaNegocioException("Hay observaciones sin levantar.");
        if (!x.Inspecciones.Any(i => i.Estado == EstadoInspeccion.Realizada)) throw new ReglaNegocioException("El informe técnico requiere una inspección realizada.");
    }

    protected static string HoraLima(DateTime utc) => utc.AddHours(-5).ToString("dd/MM/yyyy HH:mm", System.Globalization.CultureInfo.InvariantCulture);
}
