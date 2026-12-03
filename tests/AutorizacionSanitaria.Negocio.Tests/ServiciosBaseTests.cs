namespace AutorizacionSanitaria.Negocio.Tests;

/// <summary>Usuarios, titulares, establecimientos, catálogo y bitácora (M1, M3, transversales).</summary>
public class ServiciosBaseTests
{
    private readonly Escenario s = new();

    // ---------- RNF-02 ----------
    private Usuario PrepararLogin(bool correcta)
    {
        var u = Escenario.Usuario(8, Rol.Evaluador);
        s.Usuarios.Setup(r => r.PorEmailAsync(u.Email)).ReturnsAsync(u);
        s.Hash.Setup(h => h.Verificar("hash", It.IsAny<string>())).Returns(correcta);
        s.Tokens.Setup(t => t.Emitir(u)).Returns(("token", Escenario.Ahora.AddHours(1)));
        return u;
    }

    [Fact]
    public async Task LoginCorrectoReiniciaIntentosYQuedaEnBitacora()
    {
        var u = PrepararLogin(true);
        u.IntentosFallidos = 3;
        Assert.Equal("token", (await s.UsuarioServicio.LoginAsync(new(u.Email, "x"))).Token);
        Assert.Equal(0, u.IntentosFallidos);
        Assert.Equal("LOGIN", s.Bitacora[0].Accion);
        Assert.Equal(u.Email, s.Bitacora[0].Usuario);
    }

    [Fact]
    public async Task AlQuintoIntentoSeBloquea()
    {
        var u = PrepararLogin(false);
        for (var i = 0; i < 4; i++) await Assert.ThrowsAsync<NoAutenticadoException>(() => s.UsuarioServicio.LoginAsync(new(u.Email, "x")));
        Assert.Equal(423, (await Assert.ThrowsAsync<CuentaBloqueadaException>(() => s.UsuarioServicio.LoginAsync(new(u.Email, "x")))).Codigo);
        Assert.Equal(Escenario.Ahora.AddMinutes(15), u.BloqueadoHasta);
        Assert.Contains(s.Bitacora, b => b.Accion == "BLOQUEAR_CUENTA");
        s.Hash.Setup(h => h.Verificar("hash", It.IsAny<string>())).Returns(true);
        await Assert.ThrowsAsync<CuentaBloqueadaException>(() => s.UsuarioServicio.LoginAsync(new(u.Email, "correcta")));
    }

    [Fact]
    public async Task UsuarioInactivoOInexistenteNoEntra()
    {
        var u = PrepararLogin(true);
        u.Activo = false;
        await Assert.ThrowsAsync<NoAutenticadoException>(() => s.UsuarioServicio.LoginAsync(new(u.Email, "x")));
        await Assert.ThrowsAsync<NoAutenticadoException>(() => s.UsuarioServicio.LoginAsync(new("nadie@x.pe", "x")));
        await Assert.ThrowsAsync<ValidacionException>(() => s.UsuarioServicio.LoginAsync(new("", "")));
    }

    [Fact]
    public async Task CrearDesbloquearYActualizarUsuario()
    {
        s.Hash.Setup(h => h.Crear(It.IsAny<string>())).Returns("h");
        var d = await s.UsuarioServicio.CrearAsync(new("Ana", "ana@x.pe", "Demo123!", [Rol.Inspector]));
        Assert.Equal(Rol.Inspector, Assert.Single(d.Roles));
        await Assert.ThrowsAsync<ValidacionException>(() => s.UsuarioServicio.CrearAsync(new("", "mal", "corta", [])));
        s.Evaluador.BloqueadoHasta = Escenario.Ahora;
        await s.UsuarioServicio.DesbloquearAsync(2);
        Assert.Null(s.Evaluador.BloqueadoHasta);
        var r = await s.UsuarioServicio.ActualizarAsync(2, new("Nuevo", [Rol.Autoridad], false));
        Assert.Equal(Rol.Autoridad, Assert.Single(r.Roles));
    }

    [Fact]
    public async Task ElAdministradorNoPuedeQuitarseElRol()
    {
        var admin = Escenario.Usuario(9, Rol.Administrador);
        s.Usuarios.Setup(r => r.PorIdAsync(9)).ReturnsAsync(admin);
        s.Entrar(admin);
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.UsuarioServicio.ActualizarAsync(9, new("A", [Rol.Inspector], true)));
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.UsuarioServicio.ActualizarAsync(9, new("A", [Rol.Administrador], false)));
    }

    // ---------- Titular (RF-01) ----------
    private static TitularGuardar Datos(TipoPersona tipo = TipoPersona.NATURAL, RepresentanteDto? r = null) =>
        new(tipo, TipoDocumentoIdentidad.DNI, "12345678", "20100070970", "Razón", "Av. Uno", null, "t@x.pe", r);

    [Fact]
    public async Task TitularSeRegistraUnaSolaVez()
    {
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.TitularServicio.RegistrarAsync(Datos()));
        s.Entrar(Escenario.Usuario(77, Rol.Titular));
        Assert.Equal("20100070970", (await s.TitularServicio.RegistrarAsync(Datos())).Ruc);
        Assert.DoesNotContain(s.Bitacora, b => (b.Detalle ?? "").Contains("12345678")); // RNF-11
    }

    [Fact]
    public async Task PersonaJuridicaNecesitaRepresentante()
    {
        s.Entrar(Escenario.Usuario(77, Rol.Titular));
        var e = await Assert.ThrowsAsync<ValidacionException>(() => s.TitularServicio.RegistrarAsync(Datos(TipoPersona.JURIDICA)));
        Assert.Contains("representanteLegal", e.Errores.Keys);
        var d = await s.TitularServicio.RegistrarAsync(Datos(TipoPersona.JURIDICA, new(TipoDocumentoIdentidad.DNI, "87654321", "Ana", "Paz")));
        Assert.Equal("Ana", d.RepresentanteLegal!.Nombres);
    }

    [Fact]
    public async Task RucRepetidoSeRechaza()
    {
        s.Establecimientos.Setup(e => e.ExisteRucAsync("20100070970", 7)).ReturnsAsync(true);
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.TitularServicio.ActualizarAsync(Datos()));
    }

    // ---------- Establecimiento (RF-02 a RF-06) ----------
    private static SedeGuardar Sede => new("Central", "Av. Dos", "Lima", "Lima", "Miraflores", "150122");
    private static EstablecimientoGuardar DatosEst(int sedes = 1, string codigo = "00001234") =>
        new(1, codigo, "Clínica", new("Dra. Paz", "12345"), ["Medicina"], null, null, null, Enumerable.Repeat(Sede, sedes).ToList());

    [Fact]
    public async Task RegistraEstablecimientoYAsignaAutoridad()
    {
        s.Renipress.Setup(r => r.ValidarAsync("00001234")).ReturnsAsync(new RespuestaRenipress(true, "Clínica"));
        var e = await s.EstablecimientoServicio.RegistrarAsync(DatosEst());
        Assert.Equal("DIRIS Lima Centro", e.Sedes[0].AutoridadCompetente);
        Assert.True(Assert.IsType<Establecimiento>(s.Agregados[0]).CodigoIpressValidado);
    }

    [Fact] // RNF-18
    public async Task SiRenipressNoRespondeQuedaPorValidar()
    {
        s.Renipress.Setup(r => r.ValidarAsync(It.IsAny<string>())).ReturnsAsync(new RespuestaRenipress(false, null, NoDisponible: true));
        await s.EstablecimientoServicio.RegistrarAsync(DatosEst());
        Assert.False(Assert.IsType<Establecimiento>(s.Agregados[0]).CodigoIpressValidado);
    }

    [Fact]
    public async Task RechazaCodigoInvalidoRepetidoYExcesoDeSedes()
    {
        s.Renipress.Setup(r => r.ValidarAsync(It.IsAny<string>())).ReturnsAsync(new RespuestaRenipress(false, null));
        await Assert.ThrowsAsync<ValidacionException>(() => s.EstablecimientoServicio.RegistrarAsync(DatosEst()));
        await Assert.ThrowsAsync<ValidacionException>(() => s.EstablecimientoServicio.RegistrarAsync(DatosEst(codigo: "12")));
        await Assert.ThrowsAsync<ValidacionException>(() => s.EstablecimientoServicio.RegistrarAsync(DatosEst(sedes: 3)));
        s.Establecimientos.Setup(e => e.ExisteCodigoIpressAsync("00001234")).ReturnsAsync(true);
        Assert.Contains("ya está asociado", (await s.EstablecimientoServicio.ValidarRenipressAsync("00001234")).Mensaje);
    }

    [Fact]
    public async Task SedesHastaElMaximoDeLaCategoria()
    {
        await s.EstablecimientoServicio.AgregarSedeAsync(20, Sede);
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.EstablecimientoServicio.AgregarSedeAsync(20, Sede));
    }

    [Theory] // RF-34
    [InlineData(CampoCambio.direccion, "Av. Nueva", "Av. Uno 100")]
    [InlineData(CampoCambio.servicios, "A, B", "Medicina general")]
    [InlineData(CampoCambio.titular, "Nueva SAC", "Clínica Prueba SAC")]
    [InlineData(CampoCambio.directorMedico, "Dr. Sol", "Dra. Paz (CMP 111)")]
    public async Task CambioDeDatosGuardaElValorAnterior(CampoCambio campo, string nuevo, string anterior)
    {
        s.Est.NombrarDirector("Dra. Paz", "111", Escenario.Hoy.AddDays(-9));
        var c = await s.EstablecimientoServicio.RegistrarCambioAsync(20, new(campo, nuevo, "sustento"));
        Assert.Equal(anterior, c.ValorAnterior);
        Assert.Equal(nuevo, c.ValorNuevo);
        if (campo == CampoCambio.directorMedico) Assert.Equal(2, s.Est.Directores.Count); // conserva al anterior
    }

    [Fact] // RNF-04
    public async Task OtroTitularNoAccede()
    {
        s.Entrar(Escenario.Usuario(55, Rol.Titular));
        s.Expediente(EstadoExpediente.Registrado);
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.EstablecimientoServicio.ObtenerAsync(20));
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.ExpedienteServicio.ObtenerAsync(100));
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.DocumentoServicio.DescargarAsync(50));
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.EstablecimientoServicio.AgregarSedeAsync(20, Sede));
    }

    // ---------- Catálogo (RF-13 a RF-15) ----------
    [Fact]
    public async Task EditarRequisitoCreaOtraVersion()
    {
        s.Catalogo.Setup(c => c.RequisitoVigenteAsync(10)).ReturnsAsync(s.Requisito);
        var r = await s.CatalogoServicio.ActualizarRequisitoAsync(10, new("Plano firmado", null, null, true, [".PDF"], false, 1, 1));
        Assert.False(s.Requisito.Activo);
        Assert.Equal("Plano", s.Requisito.NombreRequisito);
        Assert.Equal(5, r.VersionCatalogo);
        Assert.Equal("pdf", Assert.Single(r.Formatos));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(11)]
    public async Task VigenciaFueraDeRango(int anios) => await Assert.ThrowsAsync<ValidacionException>(() => s.CatalogoServicio.ActualizarTipoAsync(1, new(anios)));

    [Fact]
    public async Task EliminarRequisitoSoloLoDesactiva()
    {
        s.Catalogo.Setup(c => c.RequisitoVigenteAsync(10)).ReturnsAsync(s.Requisito);
        await s.CatalogoServicio.EliminarRequisitoAsync(10);
        Assert.False(s.Requisito.Activo);
        await Assert.ThrowsAsync<NoEncontradoException>(() => s.CatalogoServicio.EliminarRequisitoAsync(999));
    }

    // ---------- Observer (RNF-18) ----------
    [Fact]
    public async Task SiFallaElCorreoLaOperacionSigueEnPie()
    {
        s.Notificador.Setup(n => n.EnviarAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>())).ThrowsAsync(new InvalidOperationException());
        s.Confirmador.Avisar(new("a@x.pe", "asunto", "m", "1"));
        await s.Confirmador.GuardarAsync();
        Assert.Equal("NOTIFICAR", Assert.Single(s.Bitacora).Accion);
    }

    [Fact]
    public async Task SiFallaElGuardadoNoSeAvisa()
    {
        s.Uow.Setup(u => u.GuardarAsync(It.IsAny<Func<IEnumerable<RegistroBitacora>>>())).ThrowsAsync(new InvalidOperationException());
        s.Confirmador.Avisar(new("a@x.pe", "asunto", "m", "1"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => s.Confirmador.GuardarAsync());
        s.Notificador.VerifyNoOtherCalls();
    }
}
