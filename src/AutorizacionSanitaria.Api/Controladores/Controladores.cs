using AutorizacionSanitaria.Api.Seguridad;
using AutorizacionSanitaria.Documentos;
using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Servicios;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace AutorizacionSanitaria.Api.Controladores;

// Rutas y roles de docs/contrato-api.md. Los controladores no tienen reglas: solo llaman al negocio.

[Route("api/auth")]
public sealed class AuthController(UsuarioServicio s) : ControladorBase
{
    [HttpPost("login"), AllowAnonymous]
    public async Task<LoginResponse> Login(LoginRequest r)
    {
        try
        {
            var res = await s.LoginAsync(r);
            Metricas.Logins.WithLabels("correcto").Inc();
            return res;
        }
        catch (AppException e)
        {
            Metricas.Logins.WithLabels(e.Codigo == 423 ? "bloqueado" : "fallido").Inc();
            throw;
        }
    }

    /// <summary>Registro público de cuentas: siempre con el rol Titular.</summary>
    [HttpPost("registro"), AllowAnonymous] public Task<LoginResponse> Registro(RegistroCuenta r) => s.RegistrarCuentaAsync(r);
    [HttpPost("logout")] public async Task<NoContentResult> Logout() { await s.LogoutAsync(); return NoContent(); }
    [HttpGet("me")] public UsuarioDto Yo() => s.Actual();
}

[Route("api/usuarios")]
public sealed class UsuariosController(UsuarioServicio s) : ControladorBase
{
    [HttpGet, Authorize(Roles = Roles.Internos)] public Task<List<UsuarioDto>> Listar(Rol? rol) => s.ListarAsync(rol);
    [HttpPost, Authorize(Roles = Roles.Administrador)] public Task<UsuarioDto> Crear(UsuarioCrear b) => s.CrearAsync(b);
    [HttpPut("{id:int}"), Authorize(Roles = Roles.Administrador)] public Task<UsuarioDto> Actualizar(int id, UsuarioActualizar b) => s.ActualizarAsync(id, b);
    [HttpPost("{id:int}/desbloquear"), Authorize(Roles = Roles.Administrador)] public async Task<NoContentResult> Desbloquear(int id) { await s.DesbloquearAsync(id); return NoContent(); }
}

[Route("api/catalogos")]
public sealed class CatalogosController(CatalogoServicio s) : ControladorBase
{
    [HttpGet("categorias")] public Task<List<CategoriaDto>> Categorias() => s.CategoriasAsync();
    [HttpGet("tipos-establecimiento")] public Task<List<TipoEstablecimientoDto>> Tipos() => s.TiposAsync();
    [HttpPut("tipos-establecimiento/{id:int}"), Authorize(Roles = Roles.Administrador)] public Task<TipoEstablecimientoDto> ActualizarTipo(int id, TipoActualizar b) => s.ActualizarTipoAsync(id, b);
    [HttpGet("tipos-solicitud")] public Task<List<TipoSolicitudDto>> TiposSolicitud() => s.TiposSolicitudAsync();
    [HttpGet("especialidades")] public Task<List<EspecialidadDto>> Especialidades() => s.EspecialidadesAsync();
    [HttpGet("requisitos")] public Task<List<RequisitoDto>> Requisitos(int? idTipoEst, int? idTipoSolicitud) => s.RequisitosAsync(idTipoEst, idTipoSolicitud);
    [HttpPost("requisitos"), Authorize(Roles = Roles.Administrador)] public Task<RequisitoDto> Crear(RequisitoGuardar b) => s.CrearRequisitoAsync(b);
    [HttpPut("requisitos/{id:int}"), Authorize(Roles = Roles.Administrador)] public Task<RequisitoDto> Actualizar(int id, RequisitoGuardar b) => s.ActualizarRequisitoAsync(id, b);
    [HttpDelete("requisitos/{id:int}"), Authorize(Roles = Roles.Administrador)] public async Task<NoContentResult> Eliminar(int id) { await s.EliminarRequisitoAsync(id); return NoContent(); }
}

[Route("api/titulares"), Authorize(Roles = Roles.Titular)]
public sealed class TitularesController(TitularServicio s) : ControladorBase
{
    [HttpGet("me")] public Task<TitularDto> Mio() => s.MioAsync();
    [HttpPost] public Task<TitularDto> Registrar(TitularGuardar b) => s.RegistrarAsync(b);
    [HttpPut("me")] public Task<TitularDto> Actualizar(TitularGuardar b) => s.ActualizarAsync(b);
}

[Route("api")]
public sealed class EstablecimientosController(EstablecimientoServicio s) : ControladorBase
{
    [HttpPost("renipress/validar")] public Task<ValidacionRenipress> Validar(RenipressRequest b) => s.ValidarRenipressAsync(b.Codigo);
    [HttpGet("establecimientos"), Authorize(Roles = Roles.Internos)] public Task<List<EstablecimientoDto>> Buscar([FromQuery] FiltroEstablecimientos f) => s.BuscarAsync(f);
    [HttpGet("establecimientos/mios"), Authorize(Roles = Roles.Titular)] public Task<List<EstablecimientoDto>> Mios() => s.MiosAsync();
    [HttpGet("establecimientos/{id:int}")] public Task<EstablecimientoDto> Obtener(int id) => s.ObtenerAsync(id);
    [HttpPost("establecimientos"), Authorize(Roles = Roles.Titular)] public Task<EstablecimientoDto> Registrar(EstablecimientoGuardar b) => s.RegistrarAsync(b);
    [HttpPost("establecimientos/{id:int}/sedes"), Authorize(Roles = Roles.Titular)] public Task<SedeDto> AgregarSede(int id, SedeGuardar b) => s.AgregarSedeAsync(id, b);
    [HttpGet("establecimientos/{id:int}/cambios")] public Task<List<CambioDatosDto>> Cambios(int id) => s.CambiosAsync(id);
    [HttpPost("establecimientos/{id:int}/cambios"), Authorize(Roles = Roles.Titular)] public Task<CambioDatosDto> RegistrarCambio(int id, CambioDatosCrear b) => s.RegistrarCambioAsync(id, b);
    [HttpGet("establecimientos/{id:int}/linea-tiempo")] public Task<List<EventoLineaTiempo>> LineaTiempo(int id) => s.LineaTiempoAsync(id);
}

[Route("api/solicitudes"), Authorize(Roles = Roles.Titular)]
public sealed class SolicitudesController(SolicitudServicio s) : ControladorBase
{
    [HttpPost]
    public async Task<SolicitudCreada> Registrar([FromForm] string? datos, [FromForm] List<IFormFile>? archivos)
    {
        var r = await s.RegistrarAsync(Leer<SolicitudCrear>(datos), Archivos(archivos));
        Metricas.SolicitudesRegistradas.Inc();
        return r;
    }
    [HttpGet("mias")] public Task<List<ExpedienteResumen>> Mias() => s.MiasAsync();
}

[Route("api/expedientes")]
public sealed class ExpedientesController(ExpedienteServicio s, InspeccionServicio inspecciones) : ControladorBase
{
    [HttpGet("bandeja"), Authorize(Roles = $"{Roles.MesaPartes},{Roles.Evaluador},{Roles.Autoridad},{Roles.Administrador}")]
    public Task<List<ExpedienteResumen>> Bandeja(EstadoExpediente? estado, string? q, bool soloVencidos = false) => s.BandejaAsync(estado, q, soloVencidos);
    [HttpGet("{id:int}")] public Task<ExpedienteDetalle> Obtener(int id) => s.ObtenerAsync(id);
    [HttpGet("{id:int}/linea-tiempo")] public Task<List<EventoLineaTiempo>> LineaTiempo(int id) => s.LineaTiempoAsync(id);
    [HttpPost("{id:int}/recibir"), Authorize(Roles = Roles.MesaPartes)] public Task<ExpedienteDetalle> Recibir(int id) => s.RecibirAsync(id);
    [HttpPost("{id:int}/admisibilidad"), Authorize(Roles = Roles.MesaPartes)] public Task<ExpedienteDetalle> Admisibilidad(int id, AdmisibilidadRequest b) => s.AdmisibilidadAsync(id, b);
    [HttpPost("{id:int}/asignar"), Authorize(Roles = Roles.MesaPartes)] public Task<ExpedienteDetalle> Asignar(int id, AsignarRequest b) => s.AsignarAsync(id, b);
    [HttpPost("{id:int}/evaluacion-documental"), Authorize(Roles = Roles.Evaluador)] public Task<ExpedienteDetalle> Evaluar(int id, EvaluacionDocumentalRequest b) => s.EvaluarDocumentosAsync(id, b);
    [HttpPost("{id:int}/inspecciones"), Authorize(Roles = Roles.Evaluador)] public Task<InspeccionDto> Programar(int id, ProgramarInspeccionRequest b) => inspecciones.ProgramarAsync(id, b);
    [HttpPost("{id:int}/informe-tecnico"), Authorize(Roles = Roles.Evaluador)] public Task<ExpedienteDetalle> Informe(int id, InformeTecnicoRequest b) => s.InformeAsync(id, b);
    [HttpPost("{id:int}/decision"), Authorize(Roles = Roles.Autoridad)]
    public Task<ExpedienteDetalle> Decidir(int id, [FromForm] string? datos, [FromForm] List<IFormFile>? archivos) => s.DecidirAsync(id, Leer<DecisionRequest>(datos), Archivos(archivos));
}

[Route("api")]
public sealed class DocumentosController(DocumentoServicio s) : ControladorBase
{
    [HttpGet("documentos/{id:int}/descarga")] public Task<EnlaceDescarga> Descargar(int id) => s.DescargarAsync(id);
    [HttpGet("documentos/{id:int}/versiones")] public Task<List<DocumentoDto>> Versiones(int id) => s.VersionesAsync(id);
    [HttpGet("documentos/alertas")] public Task<List<AlertaDocumento>> Alertas(int dias = 30) => s.AlertasAsync(dias);

    /// <summary>Descarga con enlace firmado de vigencia corta (RF-18). El archivo sale de MinIO o, sin Docker, de la carpeta local.</summary>
    [HttpGet("archivos/{enlace}"), AllowAnonymous]
    public async Task<ActionResult> Archivo(string enlace, [FromServices] EnlacesFirmados enlaces, [FromServices] IAlmacenArchivos almacen)
    {
        if (enlaces.Resolver(enlace) is not { } e || await almacen.AbrirAsync(e.Clave) is not { } contenido)
            throw new NoEncontradoException("El enlace venció o no es válido.");
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(contenido, "application/octet-stream", e.Nombre);
    }
}

[Route("api/inspecciones")]
public sealed class InspeccionesController(InspeccionServicio s) : ControladorBase
{
    [HttpGet("mias"), Authorize(Roles = Roles.Inspector)] public Task<List<InspeccionDto>> Mias() => s.MiasAsync();
    [HttpGet("{id:int}"), Authorize(Roles = Roles.Internos)] public Task<InspeccionDto> Obtener(int id) => s.ObtenerAsync(id);
    [HttpPost("{id:int}/reprogramar"), Authorize(Roles = Roles.Evaluador)] public Task<InspeccionDto> Reprogramar(int id, ReprogramarRequest b) => s.ReprogramarAsync(id, b);
    [HttpPost("{id:int}/cancelar"), Authorize(Roles = Roles.Evaluador)] public Task<InspeccionDto> Cancelar(int id, MotivoRequest b) => s.CancelarAsync(id, b);
    [HttpPost("{id:int}/no-realizada"), Authorize(Roles = Roles.Inspector)] public Task<InspeccionDto> NoRealizada(int id, MotivoRequest b) => s.NoRealizadaAsync(id, b);
    [HttpPost("{id:int}/resultado"), Authorize(Roles = Roles.Inspector)]
    public Task<InspeccionDto> Resultado(int id, [FromForm] string? datos, [FromForm] List<IFormFile>? archivos) => s.ResultadoAsync(id, Leer<ResultadoInspeccionRequest>(datos), Archivos(archivos));
}

[Route("api/observaciones")]
public sealed class ObservacionesController(ObservacionServicio s) : ControladorBase
{
    [HttpPost("{id}/subsanacion"), Authorize(Roles = Roles.Titular)]
    public Task<ObservacionDto> Subsanar(string id, [FromForm] string? datos, [FromForm] List<IFormFile>? archivos) => s.SubsanarAsync(id, Leer<SubsanacionRequest>(datos), Archivos(archivos));
    [HttpPost("{id}/verificacion"), Authorize(Roles = $"{Roles.Evaluador},{Roles.Inspector}")] public Task<ObservacionDto> Verificar(string id, VerificacionRequest b) => s.VerificarAsync(id, b);
}

[Route("api/autorizaciones")]
public sealed class AutorizacionesController(AutorizacionServicio s) : ControladorBase
{
    [HttpGet("mias"), Authorize(Roles = Roles.Titular)] public Task<List<AutorizacionDto>> Mias() => s.MiasAsync();
    [HttpGet, Authorize(Roles = Roles.Internos)] public Task<List<AutorizacionDto>> Listar(EstadoAutorizacion? estado) => s.ListarAsync(estado);
    [HttpGet("alertas")] public Task<List<AutorizacionDto>> Alertas(int dias = 90) => s.AlertasAsync(dias);
}

[Route("api")]
public sealed class ConsultasController(ConsultaServicio s) : ControladorBase
{
    [HttpGet("publico/establecimientos"), AllowAnonymous] public Task<List<EstablecimientoPublico>> Publico([FromQuery] FiltroPublico f) => s.PublicoAsync(f);
    [HttpGet("bitacora"), Authorize(Roles = Roles.Administrador)]
    public Task<Pagina<RegistroBitacoraDto>> Bitacora(string? usuario, string? accion, DateOnly? desde, DateOnly? hasta, int pagina = 1, int tamanoPagina = 20) => s.BitacoraAsync(usuario, accion, desde, hasta, pagina, tamanoPagina);
    [HttpGet("reportes/expedientes-por-estado"), Authorize(Roles = Roles.Reportes)] public Task<List<ConteoReporte>> PorEstado(DateOnly? desde, DateOnly? hasta) => s.PorEstadoAsync(desde, hasta);
    [HttpGet("reportes/expedientes-por-jurisdiccion"), Authorize(Roles = Roles.Reportes)] public Task<List<ConteoReporte>> PorJurisdiccion(DateOnly? desde, DateOnly? hasta) => s.PorJurisdiccionAsync(desde, hasta);
    [HttpGet("reportes/tiempos-atencion"), Authorize(Roles = Roles.Reportes)] public Task<List<TiempoAtencion>> Tiempos(DateOnly? desde, DateOnly? hasta) => s.TiemposAsync(desde, hasta);
}
