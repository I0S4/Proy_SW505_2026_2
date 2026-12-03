using System.Text;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Documentos;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
namespace AutorizacionSanitaria.Infraestructura.Tests;

/// <summary>Capa de Gestión documental: enlaces firmados (RF-18) y almacenamiento (RNF-14, RNF-29).</summary>
public sealed class DocumentosTests : IDisposable
{
    private readonly string _carpeta = Path.Combine(Path.GetTempPath(), "as-pruebas-" + Guid.NewGuid().ToString("N"));
    private readonly EnlacesFirmados _enlaces = new(new EphemeralDataProtectionProvider());

    private AlmacenLocal Almacen() =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Documentos:Carpeta"] = _carpeta }).Build(), _enlaces);

    public void Dispose()
    {
        if (Directory.Exists(_carpeta)) Directory.Delete(_carpeta, recursive: true);
    }

    [Fact]
    public void ElEnlaceFirmadoSeResuelveYVenceEnCincoMinutos()
    {
        var (url, expira) = _enlaces.Crear("abc.pdf", "plano.pdf");
        Assert.StartsWith("/api/archivos/", url);
        Assert.InRange(expira, DateTime.UtcNow.AddMinutes(4), DateTime.UtcNow.AddMinutes(6));
        Assert.Equal(("abc.pdf", "plano.pdf"), _enlaces.Resolver(url["/api/archivos/".Length..]));
    }

    [Fact]
    public void UnEnlaceAlteradoNoAbreNada()
    {
        var (url, _) = _enlaces.Crear("abc.pdf", "plano.pdf");
        var token = url["/api/archivos/".Length..];
        Assert.Null(_enlaces.Resolver(token[..^3] + "xyz"));
        Assert.Null(_enlaces.Resolver("cualquier-cosa"));
    }

    [Fact]
    public async Task GuardaConNombreUnicoYDevuelveElContenido()
    {
        var a = Almacen();
        var clave1 = await a.GuardarAsync(new MemoryStream("%PDF-1.7 uno"u8.ToArray()), "pdf");
        var clave2 = await a.GuardarAsync(new MemoryStream("%PDF-1.7 dos"u8.ToArray()), "pdf");
        Assert.NotEqual(clave1, clave2); // RNF-14: nombre único, no el del usuario
        Assert.EndsWith(".pdf", clave1);

        await using var s = await a.AbrirAsync(clave1);
        Assert.NotNull(s);
        Assert.Equal("%PDF-1.7 uno", await new StreamReader(s!, Encoding.UTF8).ReadToEndAsync());
        Assert.True(await a.DisponibleAsync());
    }

    [Fact]
    public async Task NoSePuedeSalirDeLaCarpetaNiAbrirLoQueNoExiste()
    {
        var a = Almacen();
        Assert.Null(await a.AbrirAsync("no-existe.pdf"));
        Assert.Null(await a.AbrirAsync(Path.Combine("..", "..", "Windows", "win.ini")));
    }

    [Fact]
    public void ConMinioConfiguradoSeRegistraMinio()
    {
        var c = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Minio:Endpoint"] = "minio:9000", ["Minio:AccessKey"] = "a", ["Minio:SecretKey"] = "b",
        }).Build();
        using var p = new ServiceCollection().AddLogging().AgregarDocumentos(c).BuildServiceProvider();
        Assert.IsType<AlmacenMinio>(p.GetRequiredService<IAlmacenArchivos>());
        Assert.Equal("documentos", p.GetRequiredService<OpcionesMinio>().Bucket); // bucket por defecto de la guía
    }

    [Fact]
    public void SinMinioSeUsaLaCarpetaLocal()
    {
        var c = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Documentos:Carpeta"] = _carpeta }).Build();
        using var p = new ServiceCollection().AddLogging().AgregarDocumentos(c).BuildServiceProvider();
        Assert.IsType<AlmacenLocal>(p.GetRequiredService<IAlmacenArchivos>());
        Assert.Null(OpcionesMinio.Desde(c));
    }
}
