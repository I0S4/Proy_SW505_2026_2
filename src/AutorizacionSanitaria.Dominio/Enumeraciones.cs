namespace AutorizacionSanitaria.Dominio;

// Se guardan y se envían como texto, con la misma escritura que usa el frontend (types.ts).
public enum Rol { Titular, MesaPartes, Evaluador, Inspector, Autoridad, Administrador }
public enum TipoPersona { NATURAL, JURIDICA }
public enum TipoDocumentoIdentidad { DNI, RUC, CE }
public enum CodigoTipoSolicitud { INICIAL, RENOVACION, MODIFICACION }
public enum EstadoEstablecimiento { Registrado, Autorizado, NoAutorizado, Suspendido }
public enum EstadoExpediente
{
    Registrado, EnRevisionAdmisibilidad, Admitido, EnEvaluacion, Observado, Subsanado,
    InspeccionProgramada, Inspeccionado, EnDecision, Aprobado, Denegado,
}
public enum OrigenDocumento { Solicitud, Subsanacion, Inspeccion, Resolucion }
public enum Severidad { Leve, Moderada, Grave }
public enum OrigenObservacion { Admisibilidad, Documental, Inspeccion }
public enum EstadoObservacion { Pendiente, Subsanada, Levantada, NoLevantada }
public enum ResultadoAdmisibilidad { Admitido, Observado }
public enum ResultadoVerificacion { Levantada, NoLevantada }
public enum ConclusionInforme { Favorable, Desfavorable }
public enum ResultadoDecision { Aprobado, Denegado }
public enum TipoInspeccion { Inicial, Verificacion }
public enum EstadoInspeccion { Programada, Reprogramada, Realizada, NoRealizada, Cancelada }
public enum ConclusionInspeccion { Conforme, ConObservaciones, NoConforme }
public enum RespuestaItem { SI, NO, NA }
public enum EstadoAutorizacion { Vigente, PorVencer, Vencida, SinEfecto }
public enum CampoCambio { titular, direccion, directorMedico, servicios, categoria }
