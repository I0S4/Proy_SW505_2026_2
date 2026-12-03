using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
namespace AutorizacionSanitaria.Integracion;

// Implementaciones provisionales para poder ejecutar el sistema.
// El Integrante 3 las cambia por RENIPRESS-mock (HTTP) y Mailpit (SMTP) en AgregarIntegracion.

/// <summary>Patrón Adapter. Termina en 0 = no existe; 99999999 = servicio caído.</summary>
public sealed class RenipressSimulado : IServicioRenipress
{
    public Task<RespuestaRenipress> ValidarAsync(string codigo) =>
        codigo == "99999999" ? throw new HttpRequestException("RENIPRESS no responde (simulado)")
        : Task.FromResult(codigo.EndsWith('0') ? new RespuestaRenipress(false, null) : new RespuestaRenipress(true, $"IPRESS {codigo}"));
}

public sealed class NotificadorRegistro(ILogger<NotificadorRegistro> log) : INotificador
{
    // RNF-11: el correo del destinatario no se escribe en los logs.
    public Task EnviarAsync(string destinatario, string asunto, string mensaje) { log.LogInformation("Notificación simulada: {Asunto}", asunto); return Task.CompletedTask; }
}

internal static class Reintentos
{
    public static async Task<T> EjecutarAsync<T>(Func<Task<T>> accion, int intentos = 3)
    {
        for (var i = 1; ; i++)
        {
            try { return await accion(); }
            catch (Exception) when (i < intentos) { await Task.Delay(200 * i); }
        }
    }
}

/// <summary>Patrón Decorator: agrega reintentos a cualquier adaptador (RNF-18).</summary>
public sealed class RenipressConReintentos(IServicioRenipress interno, ILogger<RenipressConReintentos> log) : IServicioRenipress
{
    public async Task<RespuestaRenipress> ValidarAsync(string codigo)
    {
        try { return await Reintentos.EjecutarAsync(() => interno.ValidarAsync(codigo)); }
        catch (Exception e)
        {
            log.LogError(e, "RENIPRESS no respondió tras varios intentos");
            return new RespuestaRenipress(false, null, NoDisponible: true);
        }
    }
}

/// <summary>Patrón Decorator para las notificaciones.</summary>
public sealed class NotificadorConReintentos(INotificador interno) : INotificador
{
    public Task EnviarAsync(string destinatario, string asunto, string mensaje) =>
        Reintentos.EjecutarAsync(async () => { await interno.EnviarAsync(destinatario, asunto, mensaje); return true; });
}

public static class RegistroIntegracion
{
    public static IServiceCollection AgregarIntegracion(this IServiceCollection s) => s
        .AddSingleton<RenipressSimulado>().AddSingleton<NotificadorRegistro>()
        .AddSingleton<IServicioRenipress>(p => new RenipressConReintentos(p.GetRequiredService<RenipressSimulado>(), p.GetRequiredService<ILogger<RenipressConReintentos>>()))
        .AddSingleton<INotificador>(p => new NotificadorConReintentos(p.GetRequiredService<NotificadorRegistro>()));
}
