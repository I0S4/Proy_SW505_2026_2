using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Dominio;

/// <summary>Quién hace la operación y cuándo.</summary>
public sealed record Accion(Usuario Actor, DateTime Ahora, DateOnly Hoy);

public sealed record DatosObservacion(string Descripcion, Severidad Severidad, int PlazoDias);
public sealed record EvaluacionDocumento(Documento Documento, bool Conforme, string? Comentario);

/// <summary>Patrón Observer: algo que ya ocurrió y que interesa a la bitácora o a las notificaciones.</summary>
/// <param name="IdEntidad">Se evalúa después de guardar, cuando el identificador ya existe.</param>
public sealed record EventoAuditoria(string Accion, string Entidad, Func<object> IdEntidad, string? Detalle = null);
public sealed record EventoNotificacion(string Destinatario, string Asunto, string Mensaje, string IdEntidad);
