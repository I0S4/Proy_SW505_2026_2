using System.Net;
using System.Text;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Integracion;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
namespace AutorizacionSanitaria.Infraestructura.Tests;

/// <summary>Capa de Integración: RENIPRESS por HTTP, reintentos y selección de adaptadores (RNF-16 a RNF-18).</summary>
public class IntegracionTests
{
    private sealed class HandlerFijo(HttpStatusCode codigo, string cuerpo = "") : HttpMessageHandler
    {
        public int Llamadas { get; private set; }
        public string? UltimaRuta { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Llamadas++;
            UltimaRuta = request.RequestUri!.AbsolutePath;
            return Task.FromResult(new HttpResponseMessage(codigo) { Content = new StringContent(cuerpo, Encoding.UTF8, "application/json") });
        }
    }

    private static RenipressHttp Cliente(HandlerFijo h) => new(new HttpClient(h) { BaseAddress = new Uri("http://renipress-mock:8080/") });

    [Fact]
    public async Task CodigoActivoEsValido()
    {
        var h = new HandlerFijo(HttpStatusCode.OK, """{"codigo":"00012345","nombre":"POLICLINICO SAN GABRIEL","estado":"ACTIVO"}""");
        var r = await Cliente(h).ValidarAsync("00012345");
        Assert.True(r.Valido);
        Assert.Equal("POLICLINICO SAN GABRIEL", r.NombreRegistrado);
        Assert.Equal("/api/ipress/00012345", h.UltimaRuta);
    }

    [Fact]
    public async Task CodigoInexistenteNoEsValidoYNoEsUnaFalla()
    {
        var r = await Cliente(new HandlerFijo(HttpStatusCode.NotFound)).ValidarAsync("12345670");
        Assert.False(r.Valido);
        Assert.False(r.NoDisponible);
    }

    [Fact]
    public async Task ServicioCaidoLanzaYElDecoradorReintentaYResponde()
    {
        var h = new HandlerFijo(HttpStatusCode.ServiceUnavailable);
        await Assert.ThrowsAsync<HttpRequestException>(() => Cliente(h).ValidarAsync("99999999"));

        h = new HandlerFijo(HttpStatusCode.ServiceUnavailable);
        var r = await new RenipressConReintentos(Cliente(h), NullLogger<RenipressConReintentos>.Instance).ValidarAsync("99999999");
        Assert.True(r.NoDisponible);   // RNF-18: no se detiene, informa y permite continuar
        Assert.Equal(3, h.Llamadas);   // reintentó
    }

    [Fact]
    public async Task NotificadorReintentaHastaQueSale()
    {
        var interno = new Mock<INotificador>();
        interno.SetupSequence(n => n.EnviarAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()))
            .ThrowsAsync(new IOException("SMTP caído")).ThrowsAsync(new IOException("SMTP caído")).Returns(Task.CompletedTask);
        await new NotificadorConReintentos(interno.Object).EnviarAsync("a@b.pe", "Asunto", "Mensaje");
        interno.Verify(n => n.EnviarAsync("a@b.pe", "Asunto", "Mensaje"), Times.Exactly(3));
    }

    private static ServiceProvider Proveedor(Dictionary<string, string?> ajustes)
    {
        var c = new ConfigurationBuilder().AddInMemoryCollection(ajustes).Build();
        return new ServiceCollection().AddLogging().AgregarIntegracion(c).BuildServiceProvider();
    }

    [Fact]
    public void ConConfiguracionDelDespliegueUsaLosAdaptadoresReales()
    {
        using var p = Proveedor(new() { ["Renipress:Url"] = "http://renipress-mock:8080", ["Smtp:Host"] = "mailpit", ["Smtp:Port"] = "1025" });
        Assert.IsType<RenipressConReintentos>(p.GetRequiredService<IServicioRenipress>());
        Assert.IsType<NotificadorConReintentos>(p.GetRequiredService<INotificador>());
        var smtp = p.GetRequiredService<OpcionesSmtp>();
        Assert.Equal(("mailpit", 1025), (smtp.Host, smtp.Puerto));
        Assert.NotNull(p.GetService<RenipressHttp>());
    }

    [Fact]
    public void SinConfiguracionUsaLosSimulados()
    {
        using var p = Proveedor(new());
        Assert.NotNull(p.GetRequiredService<IServicioRenipress>());
        Assert.Null(p.GetService<OpcionesSmtp>());
        Assert.NotNull(p.GetService<NotificadorRegistro>());
    }
}
