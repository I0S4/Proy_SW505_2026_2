namespace AutorizacionSanitaria.Negocio.Tests;

/// <summary>Patrón State: RF-10, RF-30.</summary>
public class EstadosTests
{
    private readonly Escenario s = new();
    private static readonly Dictionary<string, EstadoExpediente[]> Permitidos = new()
    {
        ["Recibir"] = [EstadoExpediente.Registrado],
        ["Admitir"] = [EstadoExpediente.EnRevisionAdmisibilidad],
        ["ObservarAdmisibilidad"] = [EstadoExpediente.EnRevisionAdmisibilidad],
        ["Asignar"] = [EstadoExpediente.Admitido],
        ["EvaluarDocumentos"] = [EstadoExpediente.EnEvaluacion],
        ["Programar"] = [EstadoExpediente.EnEvaluacion, EstadoExpediente.Inspeccionado],
        ["Registrar"] = [EstadoExpediente.InspeccionProgramada],
        ["Reprogramar"] = [EstadoExpediente.InspeccionProgramada],
        ["Cancelar"] = [EstadoExpediente.InspeccionProgramada],
        ["NoRealizada"] = [EstadoExpediente.InspeccionProgramada],
        ["Subsanar"] = [EstadoExpediente.Observado],
        ["Informe"] = [EstadoExpediente.Inspeccionado],
        ["Decidir"] = [EstadoExpediente.EnDecision],
    };
    public static IEnumerable<object[]> Todos() =>
        from op in Permitidos.Keys from e in Enum.GetValues<EstadoExpediente>() select new object[] { op, e };

    [Theory, MemberData(nameof(Todos))]
    public void CadaOperacionSoloSeAdmiteEnSusEstados(string op, EstadoExpediente estado)
    {
        var x = s.Expediente(estado);
        var a = s.Accion(s.Mesa);
        var i = x.Inspecciones.FirstOrDefault() ?? new Inspeccion();
        var o = x.Observaciones.FirstOrDefault() ?? new Observacion();
        Action accion = op switch
        {
            "Recibir" => () => x.Recibir(a),
            "Admitir" => () => x.Admitir(a, "m"),
            "ObservarAdmisibilidad" => () => x.ObservarAdmisibilidad(a, "m", [Escenario.Obs()]),
            "Asignar" => () => x.Asignar(a, s.Evaluador),
            "EvaluarDocumentos" => () => x.EvaluarDocumentos(a, [], []),
            "Programar" => () => x.ProgramarInspeccion(a, new Inspeccion { FechaProgramada = Escenario.Ahora.AddDays(3) }),
            "Registrar" => () => x.RegistrarInspeccion(a, i, ConclusionInspeccion.Conforme, []),
            "Reprogramar" => () => x.ReprogramarInspeccion(a, i, Escenario.Ahora.AddDays(9), "m"),
            "Cancelar" => () => x.CancelarInspeccion(a, i, "m"),
            "NoRealizada" => () => x.InspeccionNoRealizada(a, i, "m"),
            "Subsanar" => () => x.Subsanar(a, o, "c", []),
            "Informe" => () => x.EmitirInforme(a, new InformeTecnico()),
            _ => () => x.Decidir(a, new Decision { Resultado = ResultadoDecision.Denegado }),
        };
        if (Permitidos[op].Contains(estado)) accion();
        else
        {
            Assert.Equal(409, Assert.Throws<ReglaNegocioException>(accion).Codigo);
            Assert.Equal(estado, x.Estado);
        }
    }

    [Fact]
    public void CadaCambioDejaHistorialYAuditoria()
    {
        var x = s.Expediente(EstadoExpediente.Registrado);
        x.Recibir(s.Accion(s.Mesa));
        var h = x.Historial[^1];
        Assert.Equal(EstadoExpediente.Registrado, h.EstadoAnterior);
        Assert.Equal(EstadoExpediente.EnRevisionAdmisibilidad, h.EstadoNuevo);
        Assert.Equal("Usuario 5", h.Usuario);
        Assert.Contains(x.ExtraerEventos().Auditoria, e => e.Accion == "CAMBIAR_ESTADO");
    }

    [Fact]
    public void AlSubsanarLaAdmisibilidadVuelveAMesaDePartes()
    {
        var x = s.Expediente(EstadoExpediente.EnRevisionAdmisibilidad);
        x.ObservarAdmisibilidad(s.Accion(s.Mesa), "falta", [Escenario.Obs(), Escenario.Obs("otra")]);
        x.Subsanar(s.Accion(s.UsuarioTitular), x.Observaciones[0], "c", []);
        Assert.Equal(EstadoExpediente.Observado, x.Estado); // falta la segunda
        x.Subsanar(s.Accion(s.UsuarioTitular), x.Observaciones[1], "c", []);
        Assert.Equal(EstadoExpediente.EnRevisionAdmisibilidad, x.Estado);
        x.Admitir(s.Accion(s.Mesa), "ok");
        Assert.False(x.HayAbiertas);
    }

    [Fact]
    public void NoLevantadaRegresaAObservadoYSePuedeVolverASubsanar()
    {
        var x = s.Expediente(EstadoExpediente.Subsanado);
        x.VerificarSubsanacion(s.Accion(s.Evaluador), x.Observaciones[0], ResultadoVerificacion.NoLevantada, "no alcanza");
        Assert.Equal(EstadoExpediente.Observado, x.Estado);
        x.Subsanar(s.Accion(s.UsuarioTitular), x.Observaciones[0], "otra vez", []);
        Assert.Equal(EstadoExpediente.Subsanado, x.Estado);
    }

    [Fact]
    public void NoSeVerificaLoQueNadieSubsano()
    {
        var x = s.Expediente(EstadoExpediente.Observado);
        Assert.Throws<ReglaNegocioException>(() => x.VerificarSubsanacion(s.Accion(s.Evaluador), x.Observaciones[0], ResultadoVerificacion.Levantada, "c"));
    }

    [Fact]
    public void ConObservacionesAbiertasNoSeProgramaInspeccion()
    {
        var x = s.Expediente(EstadoExpediente.Subsanado);
        Assert.Throws<ReglaNegocioException>(() => x.ProgramarInspeccion(s.Accion(s.Evaluador), new Inspeccion { FechaProgramada = Escenario.Ahora.AddDays(3) }));
        x.VerificarSubsanacion(s.Accion(s.Evaluador), x.Observaciones[0], ResultadoVerificacion.Levantada, "ok");
        x.ProgramarInspeccion(s.Accion(s.Evaluador), new Inspeccion { FechaProgramada = Escenario.Ahora.AddDays(3) });
        Assert.Equal(EstadoExpediente.InspeccionProgramada, x.Estado);
    }

    [Fact]
    public void ElInformeExigeUnaInspeccionRealizada()
    {
        var x = s.Expediente(EstadoExpediente.Subsanado);
        x.VerificarSubsanacion(s.Accion(s.Evaluador), x.Observaciones[0], ResultadoVerificacion.Levantada, "ok");
        Assert.Contains("inspección realizada", Assert.Throws<ReglaNegocioException>(() => x.EmitirInforme(s.Accion(s.Evaluador), new InformeTecnico())).Message);
    }

    [Fact]
    public void HallazgosDeInspeccionGeneranObservacionesConPlazo()
    {
        var x = s.Expediente(EstadoExpediente.InspeccionProgramada);
        x.RegistrarInspeccion(s.Accion(s.Inspector), x.Inspecciones[0], ConclusionInspeccion.NoConforme, [Escenario.Obs()]);
        var o = Assert.Single(x.Observaciones);
        Assert.Equal(OrigenObservacion.Inspeccion, o.Origen);
        Assert.Equal("acta1", o.IdActa);
        Assert.Equal(Escenario.Hoy.AddDays(10), o.FechaLimite);
        Assert.Equal(EstadoExpediente.Observado, x.Estado);
    }

    [Fact]
    public void InspeccionNoRealizadaSePuedeReprogramar()
    {
        var x = s.Expediente(EstadoExpediente.InspeccionProgramada);
        var i = x.Inspecciones[0];
        x.InspeccionNoRealizada(s.Accion(s.Inspector), i, "cerrado");
        Assert.Throws<ReglaNegocioException>(() => x.RegistrarInspeccion(s.Accion(s.Inspector), i, ConclusionInspeccion.Conforme, []));
        x.ReprogramarInspeccion(s.Accion(s.Evaluador), i, Escenario.Ahora.AddDays(5), "nueva fecha");
        Assert.True(i.Pendiente);
    }

    [Fact]
    public void CancelarInspeccionRegresaAEvaluacion()
    {
        var x = s.Expediente(EstadoExpediente.InspeccionProgramada);
        x.CancelarInspeccion(s.Accion(s.Evaluador), x.Inspecciones[0], "motivo");
        Assert.Equal(EstadoExpediente.EnEvaluacion, x.Estado);
    }

    [Theory] // RF-30
    [InlineData("observacion")]
    [InlineData("noConforme")]
    [InlineData("noVigente")]
    [InlineData("sinDocumento")]
    public void NoSeApruebaSiFaltaAlgo(string caso)
    {
        var x = s.Expediente(EstadoExpediente.EnDecision);
        if (caso == "observacion") x.Observaciones.Add(new Observacion { Estado = EstadoObservacion.Subsanada });
        if (caso == "noConforme") x.Documentos[0].Conforme = false;
        if (caso == "noVigente") x.Documentos[0].Vigente = false;
        if (caso == "sinDocumento") x.Documentos.Clear();
        Assert.Throws<ReglaNegocioException>(() => x.Decidir(s.Accion(s.Autoridad), new Decision { Resultado = ResultadoDecision.Aprobado }));
        Assert.Equal(EstadoExpediente.EnDecision, x.Estado);
        x.Decidir(s.Accion(s.Autoridad), new Decision { Resultado = ResultadoDecision.Denegado }); // denegar sí se puede
        Assert.Equal(EstadoExpediente.Denegado, x.Estado);
    }

    [Fact]
    public void DiasRestantesSoloMientrasEstaEnTramite()
    {
        Assert.Equal(30, s.Expediente(EstadoExpediente.Registrado).DiasRestantes(Escenario.Hoy));
        Assert.Null(s.Expediente(EstadoExpediente.Aprobado).DiasRestantes(Escenario.Hoy));
    }
}
