namespace AutorizacionSanitaria.Negocio.Tests;

public class PatronesTests
{
    private readonly Escenario s = new();

    [Theory] // RF-03
    [InlineData("Lima", "Lima", "DIRIS Lima Centro")]
    [InlineData("Lima", "Cañete", "DIRESA Lima")]
    [InlineData("LA LIBERTAD", "Trujillo", "GERESA La Libertad")]
    [InlineData(" cusco ", "Cusco", "GERESA Cusco")]
    [InlineData("Puno", "Puno", "DIRESA Puno")]
    [InlineData("", "", "MINSA")]
    public void CadenaDeJurisdiccion(string d, string p, string esperado) => Assert.Equal(esperado, new AsignadorAutoridad().Para(d, p));

    [Fact] // RF-22
    public void ListaBaseParaConsultorio()
    {
        var l = ConstructorListaVerificacion.Para(s.Est);
        Assert.Equal(9, l.Count);
        Assert.Equal(l.Count, l.Select(i => i.IdItem).Distinct().Count());
        Assert.DoesNotContain(l, i => i.Seccion is "Internamiento" or "Radiología" or "Laboratorio");
    }

    [Fact]
    public void ListaCreceSegunTipoYServicios()
    {
        s.Tipo.RequiereInternamiento = true;
        s.Est.Servicios = ["Diagnóstico por imágenes", "Laboratorio clínico"];
        var secciones = ConstructorListaVerificacion.Para(s.Est).Select(i => i.Seccion).ToHashSet();
        foreach (var n in new[] { "Internamiento", "Emergencia", "Radiología", "Laboratorio" }) Assert.Contains(n, secciones);
    }

    [Fact] // RF-36
    public void BandejaMuestraACadaRolLoSuyo()
    {
        static bool Ve(Usuario u, Solicitud x) => EspecificacionBandeja.Para(u).Compile()(x);
        var registrado = s.Expediente(EstadoExpediente.Registrado);
        var evaluacion = s.Expediente(EstadoExpediente.EnEvaluacion);
        var decision = s.Expediente(EstadoExpediente.EnDecision);
        var documental = s.Expediente(EstadoExpediente.Observado);
        Assert.True(Ve(s.Mesa, registrado));
        Assert.False(Ve(s.Mesa, evaluacion));
        Assert.False(Ve(s.Mesa, documental));
        Assert.True(Ve(s.Evaluador, evaluacion));
        Assert.False(Ve(Escenario.Usuario(99, Rol.Evaluador), evaluacion));
        Assert.True(Ve(s.Autoridad, decision));
        Assert.False(Ve(s.Autoridad, registrado));
        Assert.True(Ve(Escenario.Usuario(9, Rol.Administrador), evaluacion));
        Assert.False(Ve(s.UsuarioTitular, registrado));
    }

    [Fact] // RF-12
    public async Task RenovacionExigeAutorizacionAnteriorPropiaYConEfecto()
    {
        var p = s.Procedimientos.Obtener(CodigoTipoSolicitud.RENOVACION);
        await Assert.ThrowsAsync<ValidacionException>(() => p.ValidarAsync(s.Est, null));
        s.Autorizaciones.Setup(a => a.PorIdAsync(1)).ReturnsAsync(new Autorizacion { IdAutorizacion = 1, IdEstablecimiento = 999 });
        await Assert.ThrowsAsync<ValidacionException>(() => p.ValidarAsync(s.Est, 1));
        s.Autorizaciones.Setup(a => a.PorIdAsync(2)).ReturnsAsync(new Autorizacion { IdAutorizacion = 2, IdEstablecimiento = 20, SinEfecto = true });
        await Assert.ThrowsAsync<ReglaNegocioException>(() => p.ValidarAsync(s.Est, 2));
        s.Autorizaciones.Setup(a => a.PorIdAsync(3)).ReturnsAsync(new Autorizacion { IdAutorizacion = 3, IdEstablecimiento = 20 });
        Assert.Equal(3, await p.ValidarAsync(s.Est, 3));
        Assert.Null(await s.Procedimientos.Obtener(CodigoTipoSolicitud.INICIAL).ValidarAsync(s.Est, null));
    }

    [Fact] // RNF-12 a RNF-14
    public async Task ArchivosSeValidanPorFormatoTamanoYContenido()
    {
        await s.Archivos.ValidarAsync(Escenario.Pdf(), ["pdf"]);
        await s.Archivos.ValidarAsync(Escenario.Archivo("f.JPEG", [0xFF, 0xD8, 0xFF, 1, 2, 3, 4, 5]), ["jpg"]);
        await Assert.ThrowsAsync<ValidacionException>(() => s.Archivos.ValidarAsync(Escenario.Archivo("f.exe", [1]), ["pdf"]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.Archivos.ValidarAsync(Escenario.Archivo("f.pdf", "MZ falso"u8.ToArray()), ["pdf"]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.Archivos.ValidarAsync(Escenario.Archivo("f.pdf", []), ["pdf"]));
        var e = await Assert.ThrowsAsync<ArchivoGrandeException>(() => s.Archivos.ValidarAsync(Escenario.Archivo("f.pdf", [1], 10 * 1024 * 1024 + 1), ["pdf"]));
        Assert.Equal(413, e.Codigo);
    }

    [Theory]
    [InlineData("20100070970", true)]
    [InlineData("20100070971", false)]
    [InlineData("99100070970", false)]
    [InlineData("2010007097", false)]
    [InlineData(null, false)]
    public void Ruc(string? ruc, bool ok) => Assert.Equal(ok, Validador.EsRuc(ruc));

    [Theory]
    [InlineData("Demo123!", true)]
    [InlineData("demo123!", false)]
    [InlineData("Demo1234", false)]
    [InlineData("De1!", false)]
    public void Contrasena(string c, bool ok) => Assert.Equal(ok, Validador.EsContrasenaSegura(c));

    [Theory]
    [InlineData(TipoDocumentoIdentidad.DNI, "12345678", true)]
    [InlineData(TipoDocumentoIdentidad.DNI, "1234567", false)]
    [InlineData(TipoDocumentoIdentidad.CE, "AB1234567", true)]
    [InlineData(TipoDocumentoIdentidad.RUC, "20100070970", true)]
    public void DocumentoDeIdentidad(TipoDocumentoIdentidad t, string n, bool ok) => Assert.Equal(ok, Validador.EsDocumento(t, n));
}
