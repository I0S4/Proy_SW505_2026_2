using AutorizacionSanitaria.Dominio;
namespace AutorizacionSanitaria.Negocio.Contratos;

// Mismos nombres que frontend/src/api/types.ts. En las peticiones todo es opcional
// para que sea el negocio quien valide y responda en español (RNF-23).

// ---------- Seguridad ----------
public sealed record UsuarioDto(int Id, string Nombre, string Email, List<Rol> Roles, bool Activo, DateTime? BloqueadoHasta);
public sealed record LoginRequest(string? Email, string? Password);
public sealed record LoginResponse(string Token, DateTime ExpiraEn, UsuarioDto Usuario);
/// <summary>Registro público: no tiene campo de roles; la cuenta siempre nace como Titular.</summary>
public sealed record RegistroCuenta(string? Nombre, string? Email, string? Password);
public sealed record UsuarioCrear(string? Nombre, string? Email, string? Password, List<Rol>? Roles);
public sealed record UsuarioActualizar(string? Nombre, List<Rol>? Roles, bool Activo);

// ---------- M3 ----------
public sealed record CategoriaDto(int IdCategoriaEst, string NombreCategoria, int MaxDirecciones);
public sealed record TipoEstablecimientoDto(int IdTipoEst, int IdCategoriaEst, string NombreTipo, bool RequiereInternamiento, string AlcanceAtencion, string? PerfilDirector, int PlazoVigenciaAnios);
public sealed record TipoActualizar(int PlazoVigenciaAnios);
public sealed record TipoSolicitudDto(int IdTipoSolicitud, string Nombre, CodigoTipoSolicitud Codigo, int PlazoLegal);
public sealed record EspecialidadDto(int IdEspecialidad, string NombreEspecialidad);
public sealed record RequisitoDto(int IdRequisito, string NombreRequisito, string? Descripcion, string? BaseLegal, bool Obligatorio, List<string> Formatos, bool TieneVigencia, int IdTipoEst, int IdTipoSolicitud, int VersionCatalogo);
public sealed record RequisitoGuardar(string? NombreRequisito, string? Descripcion, string? BaseLegal, bool Obligatorio, List<string>? Formatos, bool TieneVigencia, int IdTipoEst, int IdTipoSolicitud);

// ---------- M1 ----------
public sealed record RepresentanteDto(TipoDocumentoIdentidad? TipoDoc, string? NumeroDoc, string? Nombres, string? Apellidos);
public sealed record TitularDto(int IdTitular, TipoPersona TipoPersona, TipoDocumentoIdentidad TipoDoc, string NumeroDoc, string Ruc, string RazonSocial, string DomicilioFiscal, string? Telefono, string Correo, RepresentanteDto? RepresentanteLegal);
public sealed record TitularGuardar(TipoPersona? TipoPersona, TipoDocumentoIdentidad? TipoDoc, string? NumeroDoc, string? Ruc, string? RazonSocial, string? DomicilioFiscal, string? Telefono, string? Correo, RepresentanteDto? RepresentanteLegal);
public sealed record SedeDto(int IdSede, string Nombre, string Direccion, string Departamento, string Provincia, string Distrito, string Ubigeo, string AutoridadCompetente);
public sealed record SedeGuardar(string? Nombre, string? Direccion, string? Departamento, string? Provincia, string? Distrito, string? Ubigeo);
public sealed record DirectorDto(string? Nombres, string? NumeroColegiatura);
public sealed record EstablecimientoDto(int IdEstablecimiento, int IdTipoEst, string NombreTipo, string NombreCategoria, int IdTitular, string RazonSocialTitular, string RucTitular, string? CodigoIpress, string NombreEstablecimiento, DirectorDto DirectorMedico, List<string> Servicios, string? Telefono, string? Email, string? HorarioAtencion, EstadoEstablecimiento Estado, List<SedeDto> Sedes);
public sealed record EstablecimientoGuardar(int IdTipoEst, string? CodigoIpress, string? NombreEstablecimiento, DirectorDto? DirectorMedico, List<string>? Servicios, string? Telefono, string? Email, string? HorarioAtencion, List<SedeGuardar>? Sedes);
public sealed record RenipressRequest(string? Codigo);
public sealed record ValidacionRenipress(string Codigo, bool Valido, string Mensaje, string? NombreRegistrado = null, bool ServicioNoDisponible = false);
public sealed record CambioDatosDto(int IdCambio, CampoCambio Campo, string ValorAnterior, string ValorNuevo, string Sustento, DateTime Fecha, string Usuario);
public sealed record CambioDatosCrear(CampoCambio? Campo, string? ValorNuevo, string? Sustento);

// ---------- M2 ----------
public record ExpedienteResumen
{
    public int IdSolicitud { get; init; }
    public string NumeroExpediente { get; init; } = "";
    public string TipoSolicitud { get; init; } = "";
    public string Establecimiento { get; init; } = "";
    public string Sede { get; init; } = "";
    public EstadoExpediente Estado { get; init; }
    public DateTime FechaPresentacion { get; init; }
    public DateOnly? FechaVencimientoPlazo { get; init; }
    public string? Evaluador { get; init; }
    public int? DiasRestantes { get; init; }
}
public sealed record ExpedienteDetalle : ExpedienteResumen
{
    public ExpedienteDetalle(ExpedienteResumen r) : base(r) { }
    public int IdEstablecimiento { get; init; }
    public int IdSede { get; init; }
    public int IdTipoSolicitud { get; init; }
    public CodigoTipoSolicitud CodigoTipoSolicitud { get; init; }
    public int? IdAutorizacionAnterior { get; init; }
    public string NombreTipoEstablecimiento { get; init; } = "";
    public string Titular { get; init; } = "";
    public int VersionCatalogo { get; init; }
    public int? IdEvaluador { get; init; }
    public List<DocumentoDto> Documentos { get; init; } = [];
    public List<RequisitoDto> Requisitos { get; init; } = [];
    public List<ObservacionDto> Observaciones { get; init; } = [];
    public List<InspeccionDto> Inspecciones { get; init; } = [];
    public InformeTecnicoDto? InformeTecnico { get; init; }
    public DecisionDto? Decision { get; init; }
    public List<CambioEstadoDto> Historial { get; init; } = [];
}
public sealed record DocumentoDto(int IdDocumento, int? IdRequisito, string? NombreRequisito, string NombreArchivo, string TipoDocumento, string? Emisor, DateOnly? FechaEmision, DateOnly? FechaVencimiento, int Version, long TamanoBytes, DateTime FechaCarga, bool? Conforme);
public sealed record DocumentoMeta(int IdRequisito, string? TipoDocumento, string? Emisor, DateOnly? FechaEmision, DateOnly? FechaVencimiento);
public sealed record SubsanacionDto(string Comentario, DateTime Fecha, List<DocumentoDto> Evidencias);
public sealed record VerificacionDto(ResultadoVerificacion Resultado, string Comentario, DateTime Fecha, string Usuario);
public sealed record ObservacionDto(string IdObservacion, OrigenObservacion Origen, string Descripcion, Severidad Severidad, int PlazoDias, DateTime FechaRegistro, DateOnly FechaLimite, EstadoObservacion Estado, SubsanacionDto? Subsanacion, VerificacionDto? Verificacion);
public sealed record ObservacionCrear(string? Descripcion, Severidad? Severidad, int PlazoDias);
public sealed record CambioEstadoDto(EstadoExpediente? EstadoAnterior, EstadoExpediente EstadoNuevo, DateTime Fecha, string Usuario, string Motivo);
public sealed record InformeTecnicoDto(ConclusionInforme Conclusion, string Resumen, string? Recomendaciones, DateTime Fecha, string Evaluador);
public sealed record DecisionDto(ResultadoDecision Resultado, string Fundamento, string NumeroResolucion, DateTime Fecha, string Autoridad, DocumentoDto? Resolucion);
public sealed record SolicitudCrear(int IdEstablecimiento, int IdSede, int IdTipoSolicitud, int? IdAutorizacionAnterior, List<DocumentoMeta>? Documentos);
public sealed record SolicitudCreada(int IdSolicitud, string NumeroExpediente, EstadoExpediente Estado);
public sealed record AdmisibilidadRequest(ResultadoAdmisibilidad? Resultado, string? Motivo, List<ObservacionCrear>? Observaciones);
public sealed record AsignarRequest(int IdEvaluador);
public sealed record EvaluacionDoc(int IdDocumento, bool Conforme, string? Comentario);
public sealed record EvaluacionDocumentalRequest(List<EvaluacionDoc>? Documentos, List<ObservacionCrear>? Observaciones);
public sealed record VerificacionRequest(ResultadoVerificacion? Resultado, string? Comentario);
public sealed record SubsanacionRequest(string? Comentario, int? ReemplazaIdRequisito);
public sealed record InformeTecnicoRequest(ConclusionInforme? Conclusion, string? Resumen, string? Recomendaciones);
public sealed record DecisionRequest(ResultadoDecision? Resultado, string? Fundamento, string? NumeroResolucion, List<string>? ServiciosAutorizados);
public sealed record EventoLineaTiempo(DateTime Fecha, string Titulo, string? Detalle, string? Usuario, string Tipo);

// ---------- M4 ----------
public sealed record EnlaceDescarga(string Url, DateTime ExpiraEn);
public sealed record AlertaDocumento(int IdDocumento, string NombreArchivo, string? NombreRequisito, string NumeroExpediente, string Establecimiento, DateOnly FechaVencimiento, int DiasParaVencer);

// ---------- M5 ----------
public sealed record InspectorDto(int Id, string Nombre);
public sealed record ItemVerificacionDto(string IdItem, string Seccion, string Pregunta, RespuestaItem? Respuesta, string? Comentario);
public sealed record InspeccionDto(int IdInspeccion, int IdSolicitud, string NumeroExpediente, string Establecimiento, string Sede, string DireccionSede, TipoInspeccion TipoInspeccion, DateTime FechaProgramada, List<InspectorDto> Inspectores, EstadoInspeccion Estado, string? Motivo, ConclusionInspeccion? Conclusion, List<ItemVerificacionDto> ListaVerificacion, List<DocumentoDto> Evidencias);
public sealed record ProgramarInspeccionRequest(int? IdSede, DateTimeOffset? FechaProgramada, List<int>? IdInspectores, TipoInspeccion? TipoInspeccion);
public sealed record ReprogramarRequest(DateTimeOffset? FechaProgramada, string? Motivo);
public sealed record MotivoRequest(string? Motivo);
public sealed record RespuestaInspeccion(string? IdItem, RespuestaItem? Respuesta, string? Comentario);
public sealed record ResultadoInspeccionRequest(List<RespuestaInspeccion>? Respuestas, List<ObservacionCrear>? Hallazgos, ConclusionInspeccion? Conclusion);

// ---------- M8, M9 y transversales ----------
public sealed record AutorizacionDto(int IdAutorizacion, string NumeroAutorizacion, int IdEstablecimiento, string Establecimiento, int IdSede, string Sede, string NumeroResolucion, DateOnly FechaEmision, DateOnly FechaVencimiento, List<string> ServiciosAutorizados, EstadoAutorizacion Estado, int DiasParaVencer);
/// <summary>RNF-10: solo campos públicos. Nunca agregar RUC ni datos personales.</summary>
public sealed record EstablecimientoPublico(string NombreEstablecimiento, string Direccion, string Distrito, string Provincia, string Departamento, string Categoria, string Tipo, string? NumeroAutorizacion, string EstadoAutorizacion, DateOnly? FechaVencimiento, List<string> ServiciosAutorizados);
public sealed record RegistroBitacoraDto(long Id, DateTime Fecha, string Usuario, string Accion, string Entidad, string IdEntidad, string? Detalle, string? Ip);
public sealed record Pagina<T>(List<T> Items, int Total, int PaginaActual, int TamanoPagina)
{
    [System.Text.Json.Serialization.JsonPropertyName("pagina")]
    public int PaginaActual { get; init; } = PaginaActual;
}
public sealed record ConteoReporte(string Clave, int Cantidad);
public sealed record TiempoAtencion(string TipoSolicitud, int ExpedientesResueltos, double PromedioDias, int MaximoDias, int DentroDelPlazo);
