using System.Linq.Expressions;
using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.EntityFrameworkCore;
namespace AutorizacionSanitaria.Datos.Repositorios;

public sealed class UsuarioRepositorio(ContextoDatos db) : IUsuarioRepositorio
{
    private IQueryable<Usuario> Todos => db.Usuarios.Include(u => u.Roles);
    public Task<Usuario?> PorIdAsync(int id) => Todos.FirstOrDefaultAsync(u => u.Id == id);
    public Task<Usuario?> PorEmailAsync(string email) => Todos.FirstOrDefaultAsync(u => u.Email == email);
    public Task<List<Usuario>> ListarAsync(Rol? rol) => Todos.Where(u => rol == null || (u.Activo && u.Roles.Any(r => r.Rol == rol))).OrderBy(u => u.Id).ToListAsync();
}

public sealed class CatalogoRepositorio(ContextoDatos db) : ICatalogoRepositorio
{
    public Task<List<CategoriaEstablecimiento>> CategoriasAsync() => db.Categorias.OrderBy(c => c.IdCategoriaEst).ToListAsync();
    public Task<List<TipoEstablecimiento>> TiposAsync() => db.Tipos.Include(t => t.Categoria).OrderBy(t => t.IdTipoEst).ToListAsync();
    public Task<TipoEstablecimiento?> TipoAsync(int id) => db.Tipos.Include(t => t.Categoria).FirstOrDefaultAsync(t => t.IdTipoEst == id);
    public Task<List<TipoSolicitud>> TiposSolicitudAsync() => db.TiposSolicitud.OrderBy(t => t.IdTipoSolicitud).ToListAsync();
    public Task<TipoSolicitud?> TipoSolicitudAsync(int id) => db.TiposSolicitud.FirstOrDefaultAsync(t => t.IdTipoSolicitud == id);
    public Task<List<Especialidad>> EspecialidadesAsync() => db.Especialidades.OrderBy(e => e.IdEspecialidad).ToListAsync();
    public Task<List<Requisito>> RequisitosVigentesAsync(int? te, int? ts) =>
        db.Requisitos.Where(r => r.Activo && (te == null || r.IdTipoEst == te) && (ts == null || r.IdTipoSolicitud == ts)).OrderBy(r => r.IdRequisito).ToListAsync();
    public Task<Requisito?> RequisitoVigenteAsync(int id) => db.Requisitos.FirstOrDefaultAsync(r => r.IdRequisito == id && r.Activo);
    public async Task<int> VersionActualAsync() => await db.Requisitos.MaxAsync(r => (int?)r.VersionCatalogo) ?? 1;
}

public sealed class EstablecimientoRepositorio(ContextoDatos db) : IEstablecimientoRepositorio
{
    private IQueryable<Establecimiento> Todos => db.Establecimientos.Include(e => e.Tipo.Categoria).Include(e => e.Titular).Include(e => e.Sedes)
        .Include(e => e.Directores).ThenInclude(d => d.Profesional).AsSplitQuery();

    public Task<Titular?> TitularDeUsuarioAsync(int id) => db.Titulares.Include(t => t.RepresentanteLegal!.Persona).FirstOrDefaultAsync(t => t.IdUsuario == id);
    public Task<bool> ExisteRucAsync(string ruc, int? excepto) => db.Titulares.AnyAsync(t => t.Ruc == ruc && t.IdTitular != (excepto ?? 0));
    public Task<bool> ExisteCodigoIpressAsync(string codigo) => db.Establecimientos.AnyAsync(e => e.CodigoIpress == codigo);
    public Task<Establecimiento?> PorIdAsync(int id) => Todos.FirstOrDefaultAsync(e => e.IdEstablecimiento == id);
    public Task<List<Establecimiento>> DeTitularAsync(int id) => Todos.AsNoTrackingWithIdentityResolution().Where(e => e.IdTitular == id).OrderBy(e => e.IdEstablecimiento).ToListAsync();

    public Task<List<Establecimiento>> BuscarAsync(FiltroEstablecimientos f)
    {
        var q = Todos.AsNoTrackingWithIdentityResolution();
        if (!string.IsNullOrWhiteSpace(f.Nombre)) q = q.Where(e => e.NombreEstablecimiento.Contains(f.Nombre.Trim()));
        if (!string.IsNullOrWhiteSpace(f.Ruc)) q = q.Where(e => e.Titular.Ruc.Contains(f.Ruc.Trim()));
        if (f.IdTipoEst != null) q = q.Where(e => e.IdTipoEst == f.IdTipoEst);
        if (f.IdCategoriaEst != null) q = q.Where(e => e.Tipo.IdCategoriaEst == f.IdCategoriaEst);
        if (!string.IsNullOrWhiteSpace(f.Departamento)) q = q.Where(e => e.Sedes.Any(s => s.Departamento.Contains(f.Departamento.Trim())));
        if (f.Estado != null) q = q.Where(e => e.Estado == f.Estado);
        return q.OrderBy(e => e.IdEstablecimiento).ToListAsync();
    }

    public Task<List<CambioDatos>> CambiosAsync(int id) => db.Cambios.AsNoTracking().Where(c => c.IdEstablecimiento == id).OrderByDescending(c => c.IdCambio).ToListAsync();

    public async Task<List<(Establecimiento Est, Sede Sede, Autorizacion? Aut)>> BuscarPublicoAsync(FiltroPublico f)
    {
        var q = db.Establecimientos.AsNoTracking();
        if (f.Nombre != null) q = q.Where(e => e.NombreEstablecimiento.Contains(f.Nombre));
        if (f.Ruc != null) q = q.Where(e => e.Titular.Ruc == f.Ruc);
        if (f.Distrito != null) q = q.Where(e => e.Sedes.Any(s => s.Distrito.Contains(f.Distrito)));
        if (f.NumeroAutorizacion != null) q = q.Where(e => db.Autorizaciones.Any(a => a.IdEstablecimiento == e.IdEstablecimiento && a.NumeroAutorizacion == f.NumeroAutorizacion));
        var lista = await q.Include(e => e.Tipo.Categoria).Include(e => e.Sedes).AsSplitQuery().OrderBy(e => e.IdEstablecimiento).ToListAsync();
        var auts = (await db.Autorizaciones.AsNoTracking().Where(a => q.Any(e => e.IdEstablecimiento == a.IdEstablecimiento)).ToListAsync()).ToLookup(a => a.IdSede);
        // Por sede se muestra la autorización con efecto más reciente o, si no hay, la última.
        return lista.SelectMany(e => e.Sedes.OrderBy(s => s.IdSede).Select(s => (Est: e, Sede: s, Aut: auts[s.IdSede].OrderBy(a => a.SinEfecto).ThenByDescending(a => a.IdAutorizacion).FirstOrDefault())))
            .Where(t => (f.Distrito == null || t.Sede.Distrito.Contains(f.Distrito, StringComparison.OrdinalIgnoreCase))
                && (f.NumeroAutorizacion == null || string.Equals(t.Aut?.NumeroAutorizacion, f.NumeroAutorizacion, StringComparison.OrdinalIgnoreCase)))
            .ToList();
    }
}

public sealed class SolicitudRepositorio(ContextoDatos db) : ISolicitudRepositorio
{
    private IQueryable<Solicitud> Completa => db.Solicitudes
        .Include(x => x.Establecimiento.Tipo.Categoria).Include(x => x.Establecimiento.Titular)
        .Include(x => x.Sede).Include(x => x.TipoSolicitud).Include(x => x.Evaluador)
        .Include(x => x.InformeTecnico).Include(x => x.Decision).Include(x => x.Historial).Include(x => x.Documentos)
        .Include(x => x.Requisitos).ThenInclude(r => r.Requisito)
        .Include(x => x.Observaciones).ThenInclude(o => o.Evidencias)
        .Include(x => x.Inspecciones).ThenInclude(i => i.Inspectores)
        .Include(x => x.Inspecciones).ThenInclude(i => i.Evidencias)
        .AsSplitQuery();

    public Task<Solicitud?> PorIdAsync(int id) => Completa.FirstOrDefaultAsync(x => x.IdSolicitud == id);
    public Task<Solicitud?> PorObservacionAsync(int id) => Completa.FirstOrDefaultAsync(x => x.Observaciones.Any(o => o.Id == id));
    public Task<Solicitud?> PorInspeccionAsync(int id) => Completa.FirstOrDefaultAsync(x => x.Inspecciones.Any(i => i.IdInspeccion == id));
    public Task<Solicitud?> PorDocumentoAsync(int id) => Completa.FirstOrDefaultAsync(x => x.Documentos.Any(d => d.IdDocumento == id));
    public Task<Solicitud?> EnTramitePorSedeAsync(int idSede) =>
        db.Solicitudes.AsNoTracking().FirstOrDefaultAsync(x => x.IdSede == idSede && x.Estado != EstadoExpediente.Aprobado && x.Estado != EstadoExpediente.Denegado);

    public Task<List<Solicitud>> ListarAsync(Expression<Func<Solicitud, bool>> especificacion) => db.Solicitudes.AsNoTrackingWithIdentityResolution()
        .Include(x => x.Establecimiento).Include(x => x.Sede).Include(x => x.TipoSolicitud).Include(x => x.Evaluador).Include(x => x.Decision)
        .Where(especificacion).ToListAsync();

    public Task<List<Solicitud>> HistorialDeEstablecimientoAsync(int id) => db.Solicitudes.AsNoTracking().Include(x => x.Historial).Where(x => x.IdEstablecimiento == id).ToListAsync();
    public Task<List<Solicitud>> DeInspectorAsync(int id) => Completa.AsNoTrackingWithIdentityResolution().Where(x => x.Inspecciones.Any(i => i.Inspectores.Any(u => u.Id == id))).ToListAsync();

    public async Task<List<(Documento Doc, string Expediente, string Establecimiento)>> DocumentosPorVencerAsync(DateOnly hasta, int? idTitular)
    {
        var q = from d in db.Documentos.AsNoTracking()
                join x in db.Solicitudes on d.IdSolicitud equals x.IdSolicitud
                where d.Vigente && d.FechaVencimiento != null && d.FechaVencimiento <= hasta && (idTitular == null || x.Establecimiento.IdTitular == idTitular)
                select new { d, x.NumeroExpediente, x.Establecimiento.NombreEstablecimiento };
        return (await q.ToListAsync()).Select(t => (t.d, t.NumeroExpediente, t.NombreEstablecimiento)).ToList();
    }
}

public sealed class AutorizacionRepositorio(ContextoDatos db) : IAutorizacionRepositorio
{
    public Task<Autorizacion?> PorIdAsync(int id) => db.Autorizaciones.FirstOrDefaultAsync(a => a.IdAutorizacion == id);
    public Task<List<Autorizacion>> ListarAsync(int? idTitular, int? idEstablecimiento) => db.Autorizaciones.AsNoTrackingWithIdentityResolution()
        .Include(a => a.Establecimiento).Include(a => a.Sede)
        .Where(a => (idTitular == null || a.Establecimiento.IdTitular == idTitular) && (idEstablecimiento == null || a.IdEstablecimiento == idEstablecimiento))
        .OrderBy(a => a.IdAutorizacion).ToListAsync();
    public Task<List<Autorizacion>> PorVencerAsync(DateOnly hasta) => db.Autorizaciones.Include(a => a.Establecimiento.Titular).Where(a => !a.SinEfecto && a.FechaVencimiento <= hasta).ToListAsync();
}

public sealed class BitacoraRepositorio(ContextoDatos db) : IBitacoraRepositorio
{
    public async Task<(List<RegistroBitacora> Items, int Total)> BuscarAsync(FiltroBitacora f)
    {
        var q = db.Bitacora.AsNoTracking();
        if (f.Usuario != null) q = q.Where(b => b.Usuario.Contains(f.Usuario));
        if (f.Accion != null) q = q.Where(b => b.Accion.Contains(f.Accion));
        if (f.DesdeUtc != null) q = q.Where(b => b.Fecha >= f.DesdeUtc);
        if (f.HastaUtc != null) q = q.Where(b => b.Fecha < f.HastaUtc);
        return (await q.OrderByDescending(b => b.Id).Skip((f.Pagina - 1) * f.Tamano).Take(f.Tamano).ToListAsync(), await q.CountAsync());
    }
}
