using AutorizacionSanitaria.Dominio.Estados;
namespace AutorizacionSanitaria.Dominio.Entidades;

/// <summary>
/// Expediente: raíz del trámite. Patrón State: cada operación se delega al objeto del estado
/// actual, que decide si la permite y a qué estado pasa (RF-10).
/// </summary>
public class Solicitud
{
    public int IdSolicitud { get; set; }
    public string NumeroExpediente { get; set; } = "";
    public int IdEstablecimiento { get; set; }
    public Establecimiento Establecimiento { get; set; } = null!;
    public int IdSede { get; set; }
    public Sede Sede { get; set; } = null!;
    public int IdTipoSolicitud { get; set; }
    public TipoSolicitud TipoSolicitud { get; set; } = null!;
    public int? IdAutorizacionAnterior { get; set; }
    public int IdUsuarioSolicitante { get; set; }
    public DateTime FechaPresentacion { get; set; }
    public DateOnly FechaVencimientoPlazo { get; set; }
    public EstadoExpediente Estado { get; private set; }
    public int? IdEvaluador { get; set; }
    public Usuario? Evaluador { get; set; }
    public int VersionCatalogo { get; set; }
    /// <summary>Control de concurrencia: dos personas no pueden modificar el expediente a la vez.</summary>
    public byte[] Version { get; set; } = [];
    public DateTime FechaModificacion { get; set; }
    public List<SolicitudRequisito> Requisitos { get; set; } = [];
    public List<Documento> Documentos { get; set; } = [];
    public List<Observacion> Observaciones { get; set; } = [];
    public List<Inspeccion> Inspecciones { get; set; } = [];
    public List<CambioEstado> Historial { get; set; } = [];
    public InformeTecnico? InformeTecnico { get; set; }
    public Decision? Decision { get; set; }

    private readonly List<EventoAuditoria> _auditoria = [];
    private readonly List<EventoNotificacion> _notificaciones = [];
    public (List<EventoAuditoria> Auditoria, List<EventoNotificacion> Notificaciones) ExtraerEventos()
    {
        var eventos = (_auditoria.ToList(), _notificaciones.ToList());
        _auditoria.Clear();
        _notificaciones.Clear();
        return eventos;
    }

    private IEstadoExpediente EstadoActual => FabricaEstados.Obtener(Estado);

    public bool EsFinal => EstadoActual.EsFinal;
    public bool HayAbiertas => Observaciones.Any(o => o.Abierta);
    public int? DiasRestantes(DateOnly hoy) => EsFinal ? null : FechaVencimientoPlazo.DayNumber - hoy.DayNumber;

    // ---- Operaciones del trámite ----
    public void Registrar(Accion a)
    {
        Historial.Add(new CambioEstado { EstadoNuevo = EstadoExpediente.Registrado, Fecha = a.Ahora, Usuario = a.Actor.Nombre, Motivo = "Solicitud presentada por el titular" });
        Auditar("CREAR", $"{TipoSolicitud.Nombre}; {Documentos.Count} documento(s)");
        Notificar($"Solicitud registrada: {NumeroExpediente}");
    }
    public void Recibir(Accion a) => EstadoActual.Recibir(this, a);
    /// <summary>Permite validar el estado antes de guardar archivos o escribir en MongoDB.</summary>
    public void Comprobar(Operacion op) => EstadoActual.Comprobar(this, op);
    public void Admitir(Accion a, string motivo) => EstadoActual.Admitir(this, a, motivo);
    public void ObservarAdmisibilidad(Accion a, string motivo, IReadOnlyList<DatosObservacion> obs) => EstadoActual.ObservarAdmisibilidad(this, a, motivo, obs);
    public void Asignar(Accion a, Usuario evaluador) => EstadoActual.Asignar(this, a, evaluador);
    public void EvaluarDocumentos(Accion a, IReadOnlyList<EvaluacionDocumento> docs, IReadOnlyList<DatosObservacion> obs) => EstadoActual.EvaluarDocumentos(this, a, docs, obs);
    public void ProgramarInspeccion(Accion a, Inspeccion i) => EstadoActual.ProgramarInspeccion(this, a, i);
    public void ReprogramarInspeccion(Accion a, Inspeccion i, DateTime fecha, string motivo) => EstadoActual.ReprogramarInspeccion(this, a, i, fecha, motivo);
    public void CancelarInspeccion(Accion a, Inspeccion i, string motivo) => EstadoActual.CancelarInspeccion(this, a, i, motivo);
    public void InspeccionNoRealizada(Accion a, Inspeccion i, string motivo) => EstadoActual.InspeccionNoRealizada(this, a, i, motivo);
    public void RegistrarInspeccion(Accion a, Inspeccion i, ConclusionInspeccion c, IReadOnlyList<DatosObservacion> hallazgos) => EstadoActual.RegistrarInspeccion(this, a, i, c, hallazgos);
    public void Subsanar(Accion a, Observacion o, string comentario, IReadOnlyList<Documento> evidencias) => EstadoActual.Subsanar(this, a, o, comentario, evidencias);
    public void VerificarSubsanacion(Accion a, Observacion o, ResultadoVerificacion r, string comentario) => EstadoActual.VerificarSubsanacion(this, a, o, r, comentario);
    public void EmitirInforme(Accion a, InformeTecnico informe) => EstadoActual.EmitirInforme(this, a, informe);
    public void Decidir(Accion a, Decision d) => EstadoActual.Decidir(this, a, d);

    /// <summary>RF-30: lanza 409 si algo impide aprobar.</summary>
    public void ComprobarAprobable()
    {
        if (HayAbiertas) throw new ReglaNegocioException("No se puede aprobar: hay observaciones pendientes (RF-30).");
        var faltan = Requisitos.Select(r => r.Requisito).Where(r => r.Obligatorio &&
            !Documentos.Any(d => d.IdRequisito == r.IdRequisito && d.Vigente && d.Conforme != false)).ToList();
        if (faltan.Count > 0)
            throw new ReglaNegocioException($"No se puede aprobar: requisitos obligatorios sin cumplir ({string.Join("; ", faltan.Select(f => f.NombreRequisito))}).");
    }

    // ---- Usadas solo por los estados ----
    internal void CambiarEstado(EstadoExpediente nuevo, Accion a, string motivo)
    {
        var anterior = Estado;
        Historial.Add(new CambioEstado { EstadoAnterior = anterior, EstadoNuevo = nuevo, Fecha = a.Ahora, Usuario = a.Actor.Nombre, Motivo = motivo });
        Auditar("CAMBIAR_ESTADO", $"{anterior} → {nuevo}");
        Estado = nuevo;
    }

    internal void AgregarObservaciones(Accion a, OrigenObservacion origen, IEnumerable<DatosObservacion> obs, string? idActa = null)
    {
        foreach (var o in obs)
            Observaciones.Add(new Observacion
            {
                Origen = origen, IdActa = idActa, Descripcion = o.Descripcion, Severidad = o.Severidad,
                PlazoDias = o.PlazoDias, FechaRegistro = a.Ahora, FechaLimite = a.Hoy.AddDays(o.PlazoDias),
            });
    }

    internal void Auditar(string accion, string? detalle = null) => _auditoria.Add(new(accion, "Solicitud", () => NumeroExpediente, detalle));
    internal void Auditar(string accion, string entidad, Func<object> id, string? detalle = null) => _auditoria.Add(new(accion, entidad, id, detalle));
    internal void Notificar(string asunto, string? mensaje = null) =>
        _notificaciones.Add(new(Establecimiento.Titular.Correo, asunto, mensaje ?? $"{asunto}. Ingrese al sistema para ver el detalle.", NumeroExpediente));
}
