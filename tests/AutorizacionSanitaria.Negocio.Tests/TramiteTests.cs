using System.Linq.Expressions;
namespace AutorizacionSanitaria.Negocio.Tests;

/// <summary>Servicios del trámite (M2, M4 a M8).</summary>
public class TramiteTests
{
    private readonly Escenario s = new();
    private static readonly DocumentoMeta Meta = new(10, "Plano", "Arq. Paz", new DateOnly(2026, 1, 1), null);
    private static SolicitudCrear Crear(params DocumentoMeta[] d) => new(20, 30, 1, null, d.ToList());

    // ---------- RF-07, RF-08, RF-15 ----------
    [Fact]
    public async Task RegistraSolicitudConNumeroPlazoYVersionDeCatalogo()
    {
        var r = await s.SolicitudServicio.RegistrarAsync(Crear(Meta), [Escenario.Pdf()]);
        Assert.Equal("EXP-2026-000005", r.NumeroExpediente);
        var x = Assert.IsType<Solicitud>(s.Agregados[0]);
        Assert.Equal(4, x.VersionCatalogo);
        Assert.Equal(Escenario.Hoy.AddDays(30), x.FechaVencimientoPlazo);
        Assert.Same(s.Requisito, x.Requisitos[0].Requisito);
        s.Notificador.Verify(n => n.EnviarAsync("titular@prueba.pe", It.IsAny<string>(), It.IsAny<string>()), Times.Once);
    }

    [Fact]
    public async Task FaltaRequisitoObligatorio()
    {
        var e = await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(), []));
        Assert.Contains("Plano", e.Message);
        s.Almacen.VerifyNoOtherCalls(); // no deja archivos sueltos
    }

    [Fact]
    public async Task RechazaDocumentosMalFormados()
    {
        await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta), []));
        await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta, Meta), [Escenario.Pdf(), Escenario.Pdf()]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta, Meta with { IdRequisito = 999 }), [Escenario.Pdf(), Escenario.Pdf()]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta with { Emisor = null }), [Escenario.Pdf()]));
        s.Requisito.TieneVigencia = true;
        await Assert.ThrowsAsync<ValidacionException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta), [Escenario.Pdf()]));
    }

    [Fact]
    public async Task UnaSolaSolicitudEnTramitePorSede()
    {
        s.Solicitudes.Setup(r => r.EnTramitePorSedeAsync(30)).ReturnsAsync(new Solicitud { NumeroExpediente = "EXP-X" });
        Assert.Contains("EXP-X", (await Assert.ThrowsAsync<ReglaNegocioException>(() => s.SolicitudServicio.RegistrarAsync(Crear(Meta), [Escenario.Pdf()]))).Message);
    }

    // ---------- M2 y M7 ----------
    [Fact]
    public async Task AdmisibilidadYAsignacion()
    {
        s.Entrar(s.Mesa);
        var x = s.Expediente(EstadoExpediente.Registrado);
        await s.ExpedienteServicio.RecibirAsync(100);
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.AdmisibilidadAsync(100, new(ResultadoAdmisibilidad.Observado, null, [])));
        await s.ExpedienteServicio.AdmisibilidadAsync(100, new(ResultadoAdmisibilidad.Admitido, null, null));
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.AsignarAsync(100, new(3))); // no es evaluador
        await s.ExpedienteServicio.AsignarAsync(100, new(2));
        Assert.Equal(EstadoExpediente.EnEvaluacion, x.Estado);
        Assert.Equal(2, x.IdEvaluador);
    }

    [Fact]
    public async Task EvaluacionSoloDelEvaluadorAsignado()
    {
        s.Expediente(EstadoExpediente.EnEvaluacion);
        s.Entrar(Escenario.Usuario(99, Rol.Evaluador));
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.ExpedienteServicio.EvaluarDocumentosAsync(100, new([], [])));
        s.Entrar(s.Evaluador);
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.EvaluarDocumentosAsync(100, new([new(50, false, "mal")], [])));
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.EvaluarDocumentosAsync(100, new([new(999, true, null)], [])));
        var d = await s.ExpedienteServicio.EvaluarDocumentosAsync(100, new([new(50, false, "mal")], [new("Falta firma", Severidad.Leve, 5)]));
        Assert.Equal(EstadoExpediente.Observado, d.Estado);
    }

    [Fact]
    public async Task InformeTecnico()
    {
        s.Entrar(s.Evaluador);
        s.Expediente(EstadoExpediente.Inspeccionado);
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.InformeAsync(100, new(ConclusionInforme.Favorable, "corto", null)));
        Assert.Equal(EstadoExpediente.EnDecision, (await s.ExpedienteServicio.InformeAsync(100, new(ConclusionInforme.Favorable, "Cumple con todo lo exigido.", null))).Estado);
    }

    private static readonly DecisionRequest Aprobar = new(ResultadoDecision.Aprobado, "Cumple", "RD-9", ["Medicina general"]);

    [Fact] // RF-31, RF-32
    public async Task AprobarEmiteAutorizacionConVigenciaDelTipo()
    {
        s.Entrar(s.Autoridad);
        s.Expediente(EstadoExpediente.EnDecision);
        var d = await s.ExpedienteServicio.DecidirAsync(100, Aprobar, [Escenario.Pdf()]);
        Assert.Equal(EstadoExpediente.Aprobado, d.Estado);
        Assert.NotNull(d.Decision!.Resolucion);
        var a = Assert.IsType<Autorizacion>(Assert.Single(s.Agregados));
        Assert.Equal("AS-2026-000005", a.NumeroAutorizacion);
        Assert.Equal(Escenario.Hoy.AddYears(3), a.FechaVencimiento);
        Assert.Equal(EstadoEstablecimiento.Autorizado, s.Est.Estado);
    }

    [Fact] // RF-12
    public async Task AprobarRenovacionDejaSinEfectoLaAnterior()
    {
        s.Entrar(s.Autoridad);
        var x = s.Expediente(EstadoExpediente.EnDecision);
        var anterior = new Autorizacion { IdAutorizacion = 3, IdEstablecimiento = 20 };
        s.Autorizaciones.Setup(a => a.PorIdAsync(3)).ReturnsAsync(anterior);
        (x.TipoSolicitud, x.IdAutorizacionAnterior) = (s.Renovacion, 3);
        await s.ExpedienteServicio.DecidirAsync(100, Aprobar, [Escenario.Pdf()]);
        Assert.True(anterior.SinEfecto);
    }

    [Theory]
    [InlineData(true, EstadoEstablecimiento.Autorizado)]
    [InlineData(false, EstadoEstablecimiento.NoAutorizado)]
    public async Task DenegarRespetaOtraAutorizacionConEfecto(bool tieneOtra, EstadoEstablecimiento esperado)
    {
        s.Entrar(s.Autoridad);
        s.Est.Estado = EstadoEstablecimiento.Autorizado;
        s.Expediente(EstadoExpediente.EnDecision);
        if (tieneOtra) s.Autorizaciones.Setup(a => a.ListarAsync(null, 20)).ReturnsAsync([new Autorizacion()]);
        await s.ExpedienteServicio.DecidirAsync(100, Aprobar with { Resultado = ResultadoDecision.Denegado }, [Escenario.Pdf()]);
        Assert.Equal(esperado, s.Est.Estado);
        Assert.Empty(s.Agregados);
    }

    [Fact]
    public async Task DecisionSinResolucionOConObservacionesNoGuardaNada()
    {
        s.Entrar(s.Autoridad);
        var x = s.Expediente(EstadoExpediente.EnDecision);
        await Assert.ThrowsAsync<ValidacionException>(() => s.ExpedienteServicio.DecidirAsync(100, Aprobar, []));
        x.Observaciones.Add(new Observacion());
        await Assert.ThrowsAsync<ReglaNegocioException>(() => s.ExpedienteServicio.DecidirAsync(100, Aprobar, [Escenario.Pdf()]));
        s.Almacen.VerifyNoOtherCalls();
        Assert.Empty(s.Agregados);
    }

    [Fact]
    public async Task BandejaFiltraYOrdenaPorPlazo()
    {
        s.Entrar(s.Evaluador);
        var lejos = s.Expediente(EstadoExpediente.EnEvaluacion);
        var cerca = s.Expediente(EstadoExpediente.EnEvaluacion);
        (cerca.NumeroExpediente, cerca.FechaVencimientoPlazo) = ("EXP-2026-000002", Escenario.Hoy.AddDays(-1));
        s.Solicitudes.Setup(r => r.ListarAsync(It.IsAny<Expression<Func<Solicitud, bool>>>())).ReturnsAsync([lejos, cerca]);
        Assert.Equal("EXP-2026-000002", (await s.ExpedienteServicio.BandejaAsync(null, null, false))[0].NumeroExpediente);
        Assert.Single(await s.ExpedienteServicio.BandejaAsync(null, null, true));
        Assert.Single(await s.ExpedienteServicio.BandejaAsync(null, "000001", false));
        Assert.Empty(await s.ExpedienteServicio.BandejaAsync(EstadoExpediente.Aprobado, null, false));
    }

    [Fact]
    public async Task LineaDeTiempoReuneTodo()
    {
        s.Expediente(EstadoExpediente.Subsanado);
        var tipos = (await s.ExpedienteServicio.LineaTiempoAsync(100)).Select(e => e.Tipo).ToHashSet();
        foreach (var t in new[] { "estado", "documento", "observacion" }) Assert.Contains(t, tipos);
    }

    // ---------- M5 ----------
    private static ProgramarInspeccionRequest Programar(int dias = 3, int inspector = 3) => new(30, new DateTimeOffset(Escenario.Ahora.AddDays(dias)), [inspector], null);

    [Fact]
    public async Task ProgramaInspeccionYCreaElActa()
    {
        s.Entrar(s.Evaluador);
        s.Expediente(EstadoExpediente.EnEvaluacion);
        await Assert.ThrowsAsync<ValidacionException>(() => s.InspeccionServicio.ProgramarAsync(100, Programar(dias: -1)));
        await Assert.ThrowsAsync<ValidacionException>(() => s.InspeccionServicio.ProgramarAsync(100, Programar(inspector: 5)));
        var i = await s.InspeccionServicio.ProgramarAsync(100, Programar());
        Assert.Equal(TipoInspeccion.Inicial, i.TipoInspeccion);
        Assert.Equal(9, i.ListaVerificacion.Count);
        s.Actas.Verify(a => a.CrearAsync(It.IsAny<ActaInspeccion>()), Times.Once);
    }

    [Fact]
    public async Task ReprogramarCancelarYNoRealizada()
    {
        s.Expediente(EstadoExpediente.InspeccionProgramada);
        s.Entrar(Escenario.Usuario(98, Rol.Inspector));
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.InspeccionServicio.NoRealizadaAsync(60, new("x")));
        s.Entrar(s.Inspector);
        Assert.Equal(EstadoInspeccion.NoRealizada, (await s.InspeccionServicio.NoRealizadaAsync(60, new("cerrado"))).Estado);
        s.Entrar(s.Evaluador);
        Assert.Equal(EstadoInspeccion.Reprogramada, (await s.InspeccionServicio.ReprogramarAsync(60, new(new DateTimeOffset(Escenario.Ahora.AddDays(4)), "otra fecha"))).Estado);
        Assert.Equal(EstadoInspeccion.Cancelada, (await s.InspeccionServicio.CancelarAsync(60, new("motivo"))).Estado);
    }

    private ActaInspeccion PrepararActa()
    {
        var acta = new ActaInspeccion { Id = "acta1", ListaVerificacion = [new() { IdItem = "IT-1" }, new() { IdItem = "IT-2" }] };
        s.Actas.Setup(a => a.PorIdsAsync(It.IsAny<IReadOnlyCollection<string>>())).ReturnsAsync(new Dictionary<string, ActaInspeccion> { ["acta1"] = acta });
        s.Expediente(EstadoExpediente.InspeccionProgramada);
        s.Entrar(s.Inspector);
        return acta;
    }
    private static readonly List<RespuestaInspeccion> Completas = [new("IT-1", RespuestaItem.SI, null), new("IT-2", RespuestaItem.NO, "roto")];

    [Fact] // RF-23, RF-24, RNF-28
    public async Task ResultadoGuardaListaYHallazgosEnElActa()
    {
        var acta = PrepararActa();
        await s.InspeccionServicio.ResultadoAsync(60, new(Completas, [new("Equipo roto", Severidad.Grave, 15)], ConclusionInspeccion.ConObservaciones), [Escenario.Pdf()]);
        Assert.Equal(RespuestaItem.NO, acta.ListaVerificacion[1].Respuesta);
        Assert.Equal("Equipo roto", acta.Hallazgos[0].Descripcion);
        s.Actas.Verify(a => a.ReemplazarAsync(acta), Times.Once);
    }

    [Fact]
    public async Task ResultadoIncompletoSeRechaza()
    {
        var acta = PrepararActa();
        await Assert.ThrowsAsync<ValidacionException>(() => s.InspeccionServicio.ResultadoAsync(60, new(Completas[..1], null, ConclusionInspeccion.Conforme), [Escenario.Pdf()]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.InspeccionServicio.ResultadoAsync(60, new(Completas, [], ConclusionInspeccion.NoConforme), [Escenario.Pdf()]));
        await Assert.ThrowsAsync<ValidacionException>(() => s.InspeccionServicio.ResultadoAsync(60, new(Completas, [], ConclusionInspeccion.Conforme), []));
        s.Actas.Verify(a => a.ReemplazarAsync(acta), Times.Never);
    }

    // ---------- M6 y M4 ----------
    [Fact] // RF-17
    public async Task SubsanarConReemplazoConservaLaVersionAnterior()
    {
        var x = s.Expediente(EstadoExpediente.Observado);
        await s.ObservacionServicio.SubsanarAsync("OBS-0001", new("Corregido", 10), [Escenario.Pdf()]);
        Assert.False(x.Documentos[0].Vigente);
        Assert.True(x.Documentos[1].Vigente);
        Assert.Equal(new[] { 2, 1 }, (await s.DocumentoServicio.VersionesAsync(50)).Select(d => d.Version).ToArray());
    }

    [Fact]
    public async Task SubsanarValidaDatosYCodigo()
    {
        s.Expediente(EstadoExpediente.Observado);
        await Assert.ThrowsAsync<ValidacionException>(() => s.ObservacionServicio.SubsanarAsync("OBS-0001", new("c", null), []));
        await Assert.ThrowsAsync<ValidacionException>(() => s.ObservacionServicio.SubsanarAsync("OBS-0001", new("c", 999), [Escenario.Pdf()]));
        await Assert.ThrowsAsync<NoEncontradoException>(() => s.ObservacionServicio.SubsanarAsync("xyz", new("c", null), [Escenario.Pdf()]));
    }

    [Fact]
    public async Task VerificarSoloQuienCorresponde()
    {
        s.Expediente(EstadoExpediente.Subsanado);
        s.Entrar(s.Inspector); // la observación es documental
        await Assert.ThrowsAsync<AccesoDenegadoException>(() => s.ObservacionServicio.VerificarAsync("OBS-0001", new(ResultadoVerificacion.Levantada, "ok")));
        s.Entrar(s.Evaluador);
        Assert.Equal(EstadoObservacion.Levantada, (await s.ObservacionServicio.VerificarAsync("OBS-0001", new(ResultadoVerificacion.Levantada, "ok"))).Estado);
    }

    [Fact] // RF-18
    public async Task DescargaDaEnlaceTemporalYQuedaEnBitacora()
    {
        s.Expediente(EstadoExpediente.Registrado);
        s.Almacen.Setup(a => a.CrearEnlace("k", "plano.pdf")).Returns(("/x", Escenario.Ahora.AddMinutes(5)));
        Assert.Equal("/x", (await s.DocumentoServicio.DescargarAsync(50)).Url);
        Assert.Contains(s.Bitacora, b => b.Accion == "DESCARGAR");
    }

    // ---------- M8 (RF-32, RF-33) ----------
    [Theory]
    [InlineData(91, EstadoAutorizacion.Vigente)]
    [InlineData(90, EstadoAutorizacion.PorVencer)]
    [InlineData(0, EstadoAutorizacion.PorVencer)]
    [InlineData(-1, EstadoAutorizacion.Vencida)]
    public void EstadoSegunFecha(int dias, EstadoAutorizacion esperado)
    {
        var a = new Autorizacion { FechaVencimiento = Escenario.Hoy.AddDays(dias) };
        Assert.Equal(esperado, a.EstadoEn(Escenario.Hoy));
        a.SinEfecto = true;
        Assert.Equal(EstadoAutorizacion.SinEfecto, a.EstadoEn(Escenario.Hoy));
    }

    [Theory]
    [InlineData(60, null, 1, 90)]
    [InlineData(60, 90, 0, 90)]
    [InlineData(30, 90, 1, 30)]
    [InlineData(5, 30, 1, 7)]
    [InlineData(0, 7, 1, 0)]
    [InlineData(-3, 0, 0, 0)]
    [InlineData(-3, null, 1, 0)]
    public async Task CadaAvisoDeVencimientoSaleUnaVez(int dias, int? ultimo, int avisos, int umbral)
    {
        var a = new Autorizacion { NumeroAutorizacion = "AS-1", Establecimiento = s.Est, FechaVencimiento = Escenario.Hoy.AddDays(dias), UltimoUmbralAlertado = ultimo };
        s.Autorizaciones.Setup(r => r.PorVencerAsync(Escenario.Hoy.AddDays(90))).ReturnsAsync([a]);
        Assert.Equal(avisos, await s.Alertas.RevisarAsync());
        Assert.Equal(umbral, a.UltimoUmbralAlertado);
        s.Notificador.Verify(n => n.EnviarAsync("titular@prueba.pe", It.IsAny<string>(), It.IsAny<string>()), Times.Exactly(avisos));
    }
}
