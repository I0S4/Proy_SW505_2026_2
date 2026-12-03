using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M8 · RF-32 y RF-33.</summary>
public sealed class AutorizacionServicio(IAutorizacionRepositorio repo, Acceso acceso)
{
    public async Task<List<AutorizacionDto>> MiasAsync() =>
        await acceso.TitularAsync() is { } t ? (await repo.ListarAsync(idTitular: t.IdTitular)).OrderByDescending(a => a.IdAutorizacion).Select(a => a.ADto(acceso.Hoy)).ToList() : [];

    public async Task<List<AutorizacionDto>> ListarAsync(EstadoAutorizacion? estado) =>
        (await repo.ListarAsync()).Select(a => a.ADto(acceso.Hoy)).Where(a => estado == null || a.Estado == estado).ToList();

    public async Task<List<AutorizacionDto>> AlertasAsync(int dias) =>
        (await repo.ListarAsync(idTitular: await acceso.FiltroTitularAsync())).Select(a => a.ADto(acceso.Hoy))
        .Where(a => a.Estado != EstadoAutorizacion.SinEfecto && a.DiasParaVencer <= dias).OrderBy(a => a.DiasParaVencer).ToList();
}

/// <summary>Tarea diaria: avisa por correo a los 90, 30 y 7 días, y al vencer. Cada aviso sale una sola vez.</summary>
public sealed class AlertaVencimientoServicio(IAutorizacionRepositorio repo, Confirmador confirmador, IReloj reloj)
{
    private static readonly int[] Umbrales = [0, 7, 30, 90];

    public async Task<int> RevisarAsync()
    {
        var avisos = 0;
        foreach (var a in await repo.PorVencerAsync(reloj.Hoy.AddDays(90)))
        {
            var dias = a.DiasParaVencer(reloj.Hoy);
            var umbral = Umbrales.First(u => Math.Max(dias, 0) <= u);
            if (a.UltimoUmbralAlertado <= umbral) continue; // ya avisado
            a.UltimoUmbralAlertado = umbral;
            var asunto = dias switch
            {
                < 0 => $"La autorización {a.NumeroAutorizacion} está vencida",
                0 => $"La autorización {a.NumeroAutorizacion} vence hoy",
                _ => $"La autorización {a.NumeroAutorizacion} vence en {dias} día(s)",
            };
            confirmador.Avisar(new(a.Establecimiento.Titular.Correo, asunto, $"{asunto}. Puede solicitar la renovación desde el sistema.", a.NumeroAutorizacion));
            avisos++;
        }
        if (avisos > 0) await confirmador.GuardarAsync();
        return avisos;
    }
}
