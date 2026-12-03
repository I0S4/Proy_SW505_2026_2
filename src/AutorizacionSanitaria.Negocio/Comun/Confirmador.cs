using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.Extensions.Logging;
namespace AutorizacionSanitaria.Negocio.Comun;

/// <summary>
/// Patrón Observer: recoge los eventos de la operación. La bitácora se guarda en la misma
/// transacción; los avisos salen después y, si fallan, la operación sigue en pie (RNF-18).
/// </summary>
public sealed class Confirmador(IUnidadDeTrabajo uow, INotificador notificador, ISesion sesion, IReloj reloj, ILogger<Confirmador> log)
{
    private readonly List<EventoAuditoria> _auditoria = [];
    private readonly List<EventoNotificacion> _avisos = [];

    /// <summary>Solo para el inicio de sesión, cuando todavía no hay usuario en la petición.</summary>
    public string? UsuarioExplicito { get; set; }

    public void Auditar(string accion, string entidad, Func<object> id, string? detalle = null) => _auditoria.Add(new(accion, entidad, id, detalle));
    public void Avisar(EventoNotificacion aviso) => _avisos.Add(aviso);

    public async Task GuardarAsync(Solicitud? expediente = null)
    {
        if (expediente != null)
        {
            expediente.FechaModificacion = reloj.Ahora; // activa el control de concurrencia
            var (auditoria, avisos) = expediente.ExtraerEventos();
            _auditoria.AddRange(auditoria);
            _avisos.AddRange(avisos);
        }
        var eventos = _auditoria.Concat(_avisos.Select(a => new EventoAuditoria("NOTIFICAR", "Notificacion", () => a.IdEntidad, a.Asunto))).ToList();
        var pendientes = _avisos.ToList();
        _auditoria.Clear();
        _avisos.Clear();

        await uow.GuardarAsync(() => eventos.Select(e => new RegistroBitacora
        {
            Fecha = reloj.Ahora, Usuario = UsuarioExplicito ?? sesion.Usuario?.Email ?? "sistema", Accion = e.Accion, Entidad = e.Entidad,
            IdEntidad = e.IdEntidad().ToString() ?? "", Detalle = Recortar(e.Detalle), Ip = sesion.Ip,
        }));

        foreach (var a in pendientes)
        {
            try { await notificador.EnviarAsync(a.Destinatario, a.Asunto, a.Mensaje); }
            catch (Exception e) { log.LogError(e, "No se pudo enviar la notificación de {Entidad}", a.IdEntidad); }
        }
    }

    private static string? Recortar(string? t) => t is { Length: > 500 } ? t[..500] : t;
}
