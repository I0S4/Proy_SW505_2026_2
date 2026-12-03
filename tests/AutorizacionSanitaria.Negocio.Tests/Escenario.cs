global using AutorizacionSanitaria.Dominio;
global using AutorizacionSanitaria.Dominio.Contratos;
global using AutorizacionSanitaria.Dominio.Entidades;
global using AutorizacionSanitaria.Dominio.Estados;
global using AutorizacionSanitaria.Negocio.Comun;
global using AutorizacionSanitaria.Negocio.Contratos;
global using AutorizacionSanitaria.Negocio.Patrones;
global using AutorizacionSanitaria.Negocio.Servicios;
using Microsoft.Extensions.Logging.Abstractions;
namespace AutorizacionSanitaria.Negocio.Tests;

/// <summary>Arma los servicios reales con repositorios simulados. El reloj está fijo en el 1 de marzo de 2026.</summary>
public sealed class Escenario
{
    public static readonly DateTime Ahora = new(2026, 3, 1, 15, 0, 0, DateTimeKind.Utc);
    public static readonly DateOnly Hoy = new(2026, 3, 1);

    public Mock<IUnidadDeTrabajo> Uow { get; } = new();
    public Mock<IUsuarioRepositorio> Usuarios { get; } = new();
    public Mock<ICatalogoRepositorio> Catalogo { get; } = new();
    public Mock<IEstablecimientoRepositorio> Establecimientos { get; } = new();
    public Mock<ISolicitudRepositorio> Solicitudes { get; } = new();
    public Mock<IAutorizacionRepositorio> Autorizaciones { get; } = new();
    public Mock<IActaRepositorio> Actas { get; } = new();
    public Mock<INotificador> Notificador { get; } = new();
    public Mock<IAlmacenArchivos> Almacen { get; } = new();
    public Mock<IServicioRenipress> Renipress { get; } = new();
    public Mock<IHashContrasena> Hash { get; } = new();
    public Mock<IEmisorTokens> Tokens { get; } = new();
    public Mock<ISesion> Sesion { get; } = new();
    public Mock<IReloj> Reloj { get; } = new();

    public List<RegistroBitacora> Bitacora { get; } = [];
    public List<object> Agregados { get; } = [];

    public Usuario UsuarioTitular { get; } = Usuario(1, Rol.Titular);
    public Usuario Evaluador { get; } = Usuario(2, Rol.Evaluador);
    public Usuario Inspector { get; } = Usuario(3, Rol.Inspector);
    public Usuario Autoridad { get; } = Usuario(4, Rol.Autoridad);
    public Usuario Mesa { get; } = Usuario(5, Rol.MesaPartes);

    public TipoEstablecimiento Tipo { get; } = new()
    {
        IdTipoEst = 1, NombreTipo = "Consultorio", PlazoVigenciaAnios = 3, Categoria = new() { NombreCategoria = "I-1", MaxDirecciones = 2 },
    };
    public TipoSolicitud Inicial { get; } = new() { IdTipoSolicitud = 1, Nombre = "Inicial", Codigo = CodigoTipoSolicitud.INICIAL, PlazoLegal = 30 };
    public TipoSolicitud Renovacion { get; } = new() { IdTipoSolicitud = 2, Nombre = "Renovación", Codigo = CodigoTipoSolicitud.RENOVACION, PlazoLegal = 20 };
    public Requisito Requisito { get; } = new() { IdRequisito = 10, NombreRequisito = "Plano", Obligatorio = true, Formatos = ["pdf"], IdTipoEst = 1, IdTipoSolicitud = 1, VersionCatalogo = 4 };
    public Titular Titular { get; } = new() { IdTitular = 7, IdUsuario = 1, Correo = "titular@prueba.pe", RazonSocial = "Clínica Prueba SAC" };
    public Establecimiento Est { get; }

    public Acceso Acceso { get; }
    public Confirmador Confirmador { get; }
    public GestorArchivos Archivos { get; }
    public FabricaProcedimientos Procedimientos { get; }

    public Escenario()
    {
        Est = new Establecimiento
        {
            IdEstablecimiento = 20, IdTipoEst = 1, Tipo = Tipo, IdTitular = 7, Titular = Titular, NombreEstablecimiento = "Clínica Prueba", Servicios = ["Medicina general"],
            Sedes = [new Sede { IdSede = 30, Nombre = "Principal", Direccion = "Av. Uno 100", Departamento = "Lima", Provincia = "Lima" }],
        };
        Reloj.SetupGet(r => r.Ahora).Returns(Ahora);
        Reloj.SetupGet(r => r.Hoy).Returns(Hoy);
        Uow.Setup(u => u.Agregar(It.IsAny<object>())).Callback<object>(Agregados.Add);
        Uow.Setup(u => u.GuardarAsync(It.IsAny<Func<IEnumerable<RegistroBitacora>>>()))
            .Callback<Func<IEnumerable<RegistroBitacora>>>(f => Bitacora.AddRange(f())).Returns(Task.CompletedTask);
        Uow.Setup(u => u.SiguienteAsync(It.IsAny<Secuencia>())).ReturnsAsync(5);
        Almacen.Setup(a => a.GuardarAsync(It.IsAny<Stream>(), It.IsAny<string>())).ReturnsAsync("clave-unica");
        Establecimientos.Setup(e => e.TitularDeUsuarioAsync(1)).ReturnsAsync(Titular);
        Establecimientos.Setup(e => e.PorIdAsync(20)).ReturnsAsync(Est);
        Catalogo.Setup(c => c.TipoAsync(1)).ReturnsAsync(Tipo);
        Catalogo.Setup(c => c.TipoSolicitudAsync(1)).ReturnsAsync(Inicial);
        Catalogo.Setup(c => c.TipoSolicitudAsync(2)).ReturnsAsync(Renovacion);
        Catalogo.Setup(c => c.RequisitosVigentesAsync(It.IsAny<int?>(), It.IsAny<int?>())).ReturnsAsync([Requisito]);
        Catalogo.Setup(c => c.VersionActualAsync()).ReturnsAsync(4);
        Autorizaciones.Setup(a => a.ListarAsync(It.IsAny<int?>(), It.IsAny<int?>())).ReturnsAsync([]);
        Actas.Setup(a => a.PorIdsAsync(It.IsAny<IReadOnlyCollection<string>>())).ReturnsAsync([]);
        Actas.Setup(a => a.CrearAsync(It.IsAny<ActaInspeccion>())).Callback<ActaInspeccion>(a => a.Id = "acta1").Returns(Task.CompletedTask);
        foreach (var u in new[] { UsuarioTitular, Evaluador, Inspector, Autoridad, Mesa }) Usuarios.Setup(r => r.PorIdAsync(u.Id)).ReturnsAsync(u);

        Acceso = new Acceso(Sesion.Object, Reloj.Object, Establecimientos.Object, Solicitudes.Object);
        Confirmador = new Confirmador(Uow.Object, Notificador.Object, Sesion.Object, Reloj.Object, NullLogger<Confirmador>.Instance);
        Archivos = new GestorArchivos(Almacen.Object, new OpcionesArchivos());
        Procedimientos = new FabricaProcedimientos([new ProcedimientoInicial(), new ProcedimientoRenovacion(Autorizaciones.Object), new ProcedimientoModificacion()]);
        Entrar(UsuarioTitular);
    }

    public UsuarioServicio UsuarioServicio => new(Usuarios.Object, Uow.Object, Confirmador, Acceso, Reloj.Object, Hash.Object, Tokens.Object, new OpcionesSeguridad());
    public CatalogoServicio CatalogoServicio => new(Catalogo.Object, Uow.Object, Confirmador);
    public TitularServicio TitularServicio => new(Establecimientos.Object, Uow.Object, Confirmador, Acceso);
    public EstablecimientoServicio EstablecimientoServicio => new(Establecimientos.Object, Catalogo.Object, Solicitudes.Object, Autorizaciones.Object, Renipress.Object, Uow.Object, Confirmador, Acceso, new AsignadorAutoridad());
    public SolicitudServicio SolicitudServicio => new(Catalogo.Object, Solicitudes.Object, Procedimientos, Archivos, Uow.Object, Confirmador, Acceso);
    public ExpedienteServicio ExpedienteServicio => new(Solicitudes.Object, Usuarios.Object, Autorizaciones.Object, Actas.Object, Procedimientos, Archivos, Uow.Object, Confirmador, Acceso);
    public InspeccionServicio InspeccionServicio => new(Solicitudes.Object, Usuarios.Object, Actas.Object, Archivos, Confirmador, Acceso);
    public ObservacionServicio ObservacionServicio => new(Archivos, Confirmador, Acceso);
    public DocumentoServicio DocumentoServicio => new(Solicitudes.Object, Almacen.Object, Confirmador, Acceso);
    public AlertaVencimientoServicio Alertas => new(Autorizaciones.Object, Confirmador, Reloj.Object);

    public void Entrar(Usuario u) => Sesion.SetupGet(s => s.Usuario).Returns(u);
    public static Usuario Usuario(int id, params Rol[] roles)
    {
        var u = new Usuario { Id = id, Nombre = $"Usuario {id}", Email = $"u{id}@prueba.pe", PasswordHash = "hash" };
        u.AsignarRoles(roles);
        return u;
    }
    public Accion Accion(Usuario u) => new(u, Ahora, Hoy);

    public static ArchivoSubido Pdf(string nombre = "a.pdf") => Archivo(nombre, "%PDF-1.7 prueba"u8.ToArray());
    public static ArchivoSubido Archivo(string nombre, byte[] datos, long? tamano = null) => new(nombre, tamano ?? datos.Length, () => new MemoryStream(datos));
    public static DatosObservacion Obs(string texto = "Falta firma") => new(texto, Severidad.Leve, 10);

    /// <summary>Lleva un expediente nuevo hasta el estado pedido usando solo operaciones válidas.</summary>
    public Solicitud Expediente(EstadoExpediente hasta)
    {
        var x = new Solicitud
        {
            IdSolicitud = 100, NumeroExpediente = "EXP-2026-000001", Establecimiento = Est, IdEstablecimiento = 20, Sede = Est.Sedes[0], IdSede = 30,
            TipoSolicitud = Inicial, IdTipoSolicitud = 1, FechaPresentacion = Ahora, FechaVencimientoPlazo = Hoy.AddDays(30),
            Requisitos = [new SolicitudRequisito { Requisito = Requisito, IdRequisito = 10 }],
            Documentos = [new Documento { IdDocumento = 50, IdRequisito = 10, NombreRequisito = "Plano", TipoDocumento = "Plano", NombreArchivo = "plano.pdf", ClaveArchivo = "k" }],
        };
        Solicitudes.Setup(s => s.PorIdAsync(100)).ReturnsAsync(x);
        Solicitudes.Setup(s => s.PorObservacionAsync(It.IsAny<int>())).ReturnsAsync(x);
        Solicitudes.Setup(s => s.PorInspeccionAsync(60)).ReturnsAsync(x);
        Solicitudes.Setup(s => s.PorDocumentoAsync(50)).ReturnsAsync(x);
        var (t, m, e) = (Accion(UsuarioTitular), Accion(Mesa), Accion(Evaluador));
        x.Registrar(t);
        var pasos = new List<(EstadoExpediente, Action)>
        {
            (EstadoExpediente.Registrado, () => { }),
            (EstadoExpediente.EnRevisionAdmisibilidad, () => x.Recibir(m)),
            (EstadoExpediente.Admitido, () => x.Admitir(m, "ok")),
            (EstadoExpediente.EnEvaluacion, () => x.Asignar(m, Evaluador)),
        };
        if (hasta is EstadoExpediente.Observado or EstadoExpediente.Subsanado)
        {
            pasos.Add((EstadoExpediente.Observado, () => { x.EvaluarDocumentos(e, [new(x.Documentos[0], false, "no")], [Obs()]); x.Observaciones[0].Id = 1; }));
            pasos.Add((EstadoExpediente.Subsanado, () => x.Subsanar(t, x.Observaciones[0], "corregido", [])));
        }
        else
        {
            pasos.Add((EstadoExpediente.InspeccionProgramada, () => x.ProgramarInspeccion(e, new Inspeccion { IdInspeccion = 60, IdActa = "acta1", FechaProgramada = Ahora.AddDays(3), Inspectores = [Inspector] })));
            pasos.Add((EstadoExpediente.Inspeccionado, () => x.RegistrarInspeccion(Accion(Inspector), x.Inspecciones[0], ConclusionInspeccion.Conforme, [])));
            pasos.Add((EstadoExpediente.EnDecision, () => x.EmitirInforme(e, new InformeTecnico { Conclusion = ConclusionInforme.Favorable })));
            var negado = hasta == EstadoExpediente.Denegado;
            pasos.Add((negado ? EstadoExpediente.Denegado : EstadoExpediente.Aprobado,
                () => x.Decidir(Accion(Autoridad), new Decision { Resultado = negado ? ResultadoDecision.Denegado : ResultadoDecision.Aprobado, NumeroResolucion = "RD-1" })));
        }
        foreach (var (estado, paso) in pasos)
        {
            paso();
            if (estado == hasta) break;
        }
        Assert.Equal(hasta, x.Estado);
        x.ExtraerEventos();
        return x;
    }
}
