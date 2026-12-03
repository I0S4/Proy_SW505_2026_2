using System.Linq.Expressions;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Dominio.Contratos;

// Patrón Repository: la capa de negocio no conoce EF Core ni MongoDB.

/// <summary>Patrón Unit of Work: confirma en una sola transacción los cambios y su bitácora.</summary>
public interface IUnidadDeTrabajo
{
    void Agregar(object entidad);
    /// <param name="bitacora">Se invoca tras el primer guardado, cuando los identificadores ya existen.</param>
    Task GuardarAsync(Func<IEnumerable<RegistroBitacora>> bitacora);
    Task<int> SiguienteAsync(Secuencia secuencia);
}
public enum Secuencia { Expediente, Autorizacion, Catalogo }

public interface IUsuarioRepositorio
{
    Task<Usuario?> PorIdAsync(int id);
    Task<Usuario?> PorEmailAsync(string email);
    Task<List<Usuario>> ListarAsync(Rol? rolActivo);
}

public interface ICatalogoRepositorio
{
    Task<List<CategoriaEstablecimiento>> CategoriasAsync();
    Task<List<TipoEstablecimiento>> TiposAsync();
    Task<TipoEstablecimiento?> TipoAsync(int id);
    Task<List<TipoSolicitud>> TiposSolicitudAsync();
    Task<TipoSolicitud?> TipoSolicitudAsync(int id);
    Task<List<Especialidad>> EspecialidadesAsync();
    Task<List<Requisito>> RequisitosVigentesAsync(int? idTipoEst, int? idTipoSolicitud);
    Task<Requisito?> RequisitoVigenteAsync(int id);
    Task<int> VersionActualAsync();
}

public sealed record FiltroEstablecimientos(string? Nombre, string? Ruc, int? IdTipoEst, int? IdCategoriaEst, string? Departamento, EstadoEstablecimiento? Estado);
public sealed record FiltroPublico(string? Nombre, string? Ruc, string? Distrito, string? NumeroAutorizacion);

public interface IEstablecimientoRepositorio
{
    Task<Titular?> TitularDeUsuarioAsync(int idUsuario);
    Task<bool> ExisteRucAsync(string ruc, int? exceptoTitular);
    Task<bool> ExisteCodigoIpressAsync(string codigo);
    Task<Establecimiento?> PorIdAsync(int id);
    Task<List<Establecimiento>> DeTitularAsync(int idTitular);
    Task<List<Establecimiento>> BuscarAsync(FiltroEstablecimientos f);
    Task<List<CambioDatos>> CambiosAsync(int idEstablecimiento);
    Task<List<(Establecimiento Est, Sede Sede, Autorizacion? Aut)>> BuscarPublicoAsync(FiltroPublico f);
}

public interface ISolicitudRepositorio
{
    Task<Solicitud?> PorIdAsync(int id);
    Task<Solicitud?> PorObservacionAsync(int idObservacion);
    Task<Solicitud?> PorInspeccionAsync(int idInspeccion);
    Task<Solicitud?> PorDocumentoAsync(int idDocumento);
    Task<Solicitud?> EnTramitePorSedeAsync(int idSede);
    /// <summary>Datos de resumen, filtrados con una especificación.</summary>
    Task<List<Solicitud>> ListarAsync(Expression<Func<Solicitud, bool>> especificacion);
    Task<List<Solicitud>> HistorialDeEstablecimientoAsync(int idEstablecimiento);
    Task<List<Solicitud>> DeInspectorAsync(int idUsuario);
    Task<List<(Documento Doc, string Expediente, string Establecimiento)>> DocumentosPorVencerAsync(DateOnly hasta, int? idTitular);
}

public interface IAutorizacionRepositorio
{
    Task<Autorizacion?> PorIdAsync(int id);
    Task<List<Autorizacion>> ListarAsync(int? idTitular = null, int? idEstablecimiento = null);
    /// <summary>Con efecto y que vencen hasta la fecha, para modificarlas.</summary>
    Task<List<Autorizacion>> PorVencerAsync(DateOnly hasta);
}

public sealed record FiltroBitacora(string? Usuario, string? Accion, DateTime? DesdeUtc, DateTime? HastaUtc, int Pagina, int Tamano);
public interface IBitacoraRepositorio
{
    Task<(List<RegistroBitacora> Items, int Total)> BuscarAsync(FiltroBitacora f);
}

/// <summary>Actas de inspección en MongoDB: lista de verificación y hallazgos (RNF-28).</summary>
public interface IActaRepositorio
{
    /// <summary>Guarda el acta y le asigna un Id.</summary>
    Task CrearAsync(ActaInspeccion acta);
    Task ReemplazarAsync(ActaInspeccion acta);
    Task<Dictionary<string, ActaInspeccion>> PorIdsAsync(IReadOnlyCollection<string> ids);
}
