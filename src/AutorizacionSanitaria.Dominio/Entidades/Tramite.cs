namespace AutorizacionSanitaria.Dominio.Entidades;

public class CambioEstado
{
    public int IdCambioEstado { get; set; }
    public int IdSolicitud { get; set; }
    public EstadoExpediente? EstadoAnterior { get; set; }
    public EstadoExpediente EstadoNuevo { get; set; }
    public DateTime Fecha { get; set; }
    public string Usuario { get; set; } = "";
    public string Motivo { get; set; } = "";
}

/// <summary>RF-15: requisito vigente cuando se presentó la solicitud.</summary>
public class SolicitudRequisito
{
    public int IdSolicitud { get; set; }
    public int IdRequisito { get; set; }
    public Requisito Requisito { get; set; } = null!;
}

public class Documento
{
    public int IdDocumento { get; set; }
    public int IdSolicitud { get; set; }
    public int? IdRequisito { get; set; }
    public string? NombreRequisito { get; set; }
    public int? IdObservacion { get; set; }
    public int? IdInspeccion { get; set; }
    public OrigenDocumento Origen { get; set; }
    public string NombreArchivo { get; set; } = "";
    /// <summary>Referencia al archivo en la capa de gestión documental.</summary>
    public string ClaveArchivo { get; set; } = "";
    public string TipoDocumento { get; set; } = "";
    public string? Emisor { get; set; }
    public DateOnly? FechaEmision { get; set; }
    public DateOnly? FechaVencimiento { get; set; }
    public int Version { get; set; } = 1;
    public long TamanoBytes { get; set; }
    public DateTime FechaCarga { get; set; }
    public bool? Conforme { get; set; }
    public string? ComentarioEvaluacion { get; set; }
    /// <summary>false cuando otra versión lo reemplazó (RF-17) o si es evidencia de una observación.</summary>
    public bool Vigente { get; set; } = true;
}

public class Observacion
{
    public int Id { get; set; }
    public int IdSolicitud { get; set; }
    public OrigenObservacion Origen { get; set; }
    /// <summary>Acta de MongoDB que contiene el hallazgo original, si viene de una inspección.</summary>
    public string? IdActa { get; set; }
    public string Descripcion { get; set; } = "";
    public Severidad Severidad { get; set; }
    public int PlazoDias { get; set; }
    public DateTime FechaRegistro { get; set; }
    public DateOnly FechaLimite { get; set; }
    public EstadoObservacion Estado { get; set; }
    public string? SubsanacionComentario { get; set; }
    public DateTime? SubsanacionFecha { get; set; }
    /// <summary>Evidencias de todas las subsanaciones; nunca se borran (RF-17).</summary>
    public List<Documento> Evidencias { get; set; } = [];
    public ResultadoVerificacion? VerificacionResultado { get; set; }
    public string? VerificacionComentario { get; set; }
    public DateTime? VerificacionFecha { get; set; }
    public string? VerificacionUsuario { get; set; }

    public string Codigo => $"OBS-{Id:D4}";
    public bool Abierta => Estado != EstadoObservacion.Levantada;
    public bool EsperaAlTitular => Estado is EstadoObservacion.Pendiente or EstadoObservacion.NoLevantada;

    public void Verificar(ResultadoVerificacion resultado, string comentario, Accion a)
    {
        Estado = resultado == ResultadoVerificacion.Levantada ? EstadoObservacion.Levantada : EstadoObservacion.NoLevantada;
        (VerificacionResultado, VerificacionComentario, VerificacionFecha, VerificacionUsuario) = (resultado, comentario, a.Ahora, a.Actor.Nombre);
    }
}

public class Inspeccion
{
    public int IdInspeccion { get; set; }
    public int IdSolicitud { get; set; }
    public int IdEstablecimiento { get; set; }
    public TipoInspeccion TipoInspeccion { get; set; }
    public DateTime FechaProgramada { get; set; }
    public DateTime? FechaNotificacion { get; set; }
    public EstadoInspeccion Estado { get; set; }
    public string? Motivo { get; set; }
    public ConclusionInspeccion? Conclusion { get; set; }
    /// <summary>ObjectId del acta en MongoDB (lista de verificación y hallazgos, RNF-28).</summary>
    public string IdActa { get; set; } = "";
    public List<Usuario> Inspectores { get; set; } = [];
    public List<Documento> Evidencias { get; set; } = [];

    public bool Pendiente => Estado is EstadoInspeccion.Programada or EstadoInspeccion.Reprogramada;
    public bool Modificable => Pendiente || Estado == EstadoInspeccion.NoRealizada;
}

public class InformeTecnico
{
    public int IdSolicitud { get; set; }
    public ConclusionInforme Conclusion { get; set; }
    public string Resumen { get; set; } = "";
    public string? Recomendaciones { get; set; }
    public DateTime Fecha { get; set; }
    public string Evaluador { get; set; } = "";
}

public class Decision
{
    public int IdSolicitud { get; set; }
    public ResultadoDecision Resultado { get; set; }
    public string Fundamento { get; set; } = "";
    public string NumeroResolucion { get; set; } = "";
    public DateTime Fecha { get; set; }
    public string Autoridad { get; set; } = "";
}

public class Autorizacion
{
    public int IdAutorizacion { get; set; }
    public string NumeroAutorizacion { get; set; } = "";
    public int IdEstablecimiento { get; set; }
    public Establecimiento Establecimiento { get; set; } = null!;
    public int IdSede { get; set; }
    public Sede Sede { get; set; } = null!;
    public string NumeroResolucion { get; set; } = "";
    public DateOnly FechaEmision { get; set; }
    public DateOnly FechaVencimiento { get; set; }
    public List<string> ServiciosAutorizados { get; set; } = [];
    public bool SinEfecto { get; set; }
    /// <summary>Último umbral (90, 30, 7 o 0 días) ya avisado, para no repetir el correo (RF-33).</summary>
    public int? UltimoUmbralAlertado { get; set; }

    public const int DiasPorVencer = 90;
    public int DiasParaVencer(DateOnly hoy) => FechaVencimiento.DayNumber - hoy.DayNumber;
    public EstadoAutorizacion EstadoEn(DateOnly hoy) =>
        SinEfecto ? EstadoAutorizacion.SinEfecto
        : DiasParaVencer(hoy) < 0 ? EstadoAutorizacion.Vencida
        : DiasParaVencer(hoy) <= DiasPorVencer ? EstadoAutorizacion.PorVencer
        : EstadoAutorizacion.Vigente;
}

public class RegistroBitacora
{
    public long Id { get; set; }
    public DateTime Fecha { get; set; }
    public string Usuario { get; set; } = "";
    public string Accion { get; set; } = "";
    public string Entidad { get; set; } = "";
    public string IdEntidad { get; set; } = "";
    public string? Detalle { get; set; }
    public string? Ip { get; set; }
}
