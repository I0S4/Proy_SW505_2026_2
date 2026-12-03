using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;
using System.Text;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
namespace AutorizacionSanitaria.Integracion;

// Capa de Integración (RNF-16): cada servicio externo se usa a través de una interfaz del Dominio.
// Con la configuración del despliegue se usan los adaptadores reales (RENIPRESS-mock por HTTP y Mailpit por SMTP);
// sin ella, los simulados en memoria, para poder desarrollar sin Docker (RNF-17).

/// <summary>Patrón Adapter: traduce la API REST de RENIPRESS (simulada en el contenedor renipress-mock) al contrato del dominio.</summary>
public sealed class RenipressHttp(HttpClient http) : IServicioRenipress
{
    private sealed record Ipress(string Codigo, string Nombre, string Estado);

    public async Task<RespuestaRenipress> ValidarAsync(string codigo)
    {
        using var r = await http.GetAsync($"api/ipress/{Uri.EscapeDataString(codigo)}");
        if (r.StatusCode == HttpStatusCode.NotFound) return new RespuestaRenipress(false, null);
        r.EnsureSuccessStatusCode(); // 5xx o caída: excepción → el decorador reintenta y responde "no disponible" (RNF-18)
        var d = await r.Content.ReadFromJsonAsync<Ipress>();
        return new RespuestaRenipress(d?.Estado == "ACTIVO", d?.Nombre);
    }
}

/// <summary>Patrón Adapter en memoria. Termina en 0 = no existe; 99999999 = servicio caído.</summary>
public sealed class RenipressSimulado : IServicioRenipress
{
    public Task<RespuestaRenipress> ValidarAsync(string codigo) =>
        codigo == "99999999" ? throw new HttpRequestException("RENIPRESS no responde (simulado)")
        : Task.FromResult(codigo.EndsWith('0') ? new RespuestaRenipress(false, null) : new RespuestaRenipress(true, $"IPRESS {codigo}"));
}

public sealed record OpcionesSmtp(string Host, int Puerto, string Remitente, bool Ssl, string? Usuario, string? Clave)
{
    public static OpcionesSmtp? Desde(IConfiguration c) =>
        c["Smtp:Host"] is { Length: > 0 } host
            ? new OpcionesSmtp(host, c.GetValue("Smtp:Port", 25), c["Smtp:Remitente"] is { Length: > 0 } r ? r : "no-responder@autorizacion-sanitaria.local",
                c.GetValue("Smtp:Ssl", false), c["Smtp:Usuario"], c["Smtp:Clave"])
            : null;
}

/// <summary>Patrón Adapter: envía los avisos del trámite por SMTP (Mailpit en el MVP, RF-40).</summary>
public sealed class NotificadorSmtp(OpcionesSmtp o) : INotificador
{
    public async Task EnviarAsync(string destinatario, string asunto, string mensaje)
    {
        using var cliente = new SmtpClient(o.Host, o.Puerto) { EnableSsl = o.Ssl, DeliveryMethod = SmtpDeliveryMethod.Network, Timeout = 10_000 };
        if (!string.IsNullOrEmpty(o.Usuario)) cliente.Credentials = new NetworkCredential(o.Usuario, o.Clave);
        using var correo = new MailMessage(new MailAddress(o.Remitente, "Autorización Sanitaria"), new MailAddress(destinatario))
        {
            Subject = asunto, Body = mensaje, SubjectEncoding = Encoding.UTF8, BodyEncoding = Encoding.UTF8,
        };
        await cliente.SendMailAsync(correo);
    }
}

/// <summary>Adaptador de respaldo sin servidor de correo: solo deja constancia en el log.</summary>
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
    public static IServiceCollection AgregarIntegracion(this IServiceCollection s, IConfiguration c)
    {
        // RENIPRESS
        if (c["Renipress:Url"] is { Length: > 0 } url)
        {
            s.AddHttpClient<RenipressHttp>(h => { h.BaseAddress = new Uri(url.TrimEnd('/') + "/"); h.Timeout = TimeSpan.FromSeconds(5); });
            s.AddTransient<IServicioRenipress>(p => new RenipressConReintentos(p.GetRequiredService<RenipressHttp>(), p.GetRequiredService<ILogger<RenipressConReintentos>>()));
        }
        else
        {
            s.AddSingleton<RenipressSimulado>();
            s.AddTransient<IServicioRenipress>(p => new RenipressConReintentos(p.GetRequiredService<RenipressSimulado>(), p.GetRequiredService<ILogger<RenipressConReintentos>>()));
        }

        // Notificaciones
        if (OpcionesSmtp.Desde(c) is { } smtp)
        {
            s.AddSingleton(smtp).AddSingleton<NotificadorSmtp>();
            s.AddSingleton<INotificador>(p => new NotificadorConReintentos(p.GetRequiredService<NotificadorSmtp>()));
        }
        else
        {
            s.AddSingleton<NotificadorRegistro>();
            s.AddSingleton<INotificador>(p => new NotificadorConReintentos(p.GetRequiredService<NotificadorRegistro>()));
        }
        return s;
    }
}
