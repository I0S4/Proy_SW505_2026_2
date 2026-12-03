using AutorizacionSanitaria.Negocio.Servicios;
namespace AutorizacionSanitaria.Api;

/// <summary>Revisa las autorizaciones al iniciar y luego una vez al día (RF-33).</summary>
public sealed class TareaVencimientos(IServiceScopeFactory fabrica, ILogger<TareaVencimientos> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var reloj = new PeriodicTimer(TimeSpan.FromDays(1));
        do
        {
            try
            {
                using var scope = fabrica.CreateScope();
                var avisos = await scope.ServiceProvider.GetRequiredService<AlertaVencimientoServicio>().RevisarAsync();
                log.LogInformation("Revisión de vencimientos: {Avisos} aviso(s)", avisos);
            }
            catch (Exception e) { log.LogError(e, "Falló la revisión de vencimientos"); }
        } while (await reloj.WaitForNextTickAsync(ct));
    }
}
