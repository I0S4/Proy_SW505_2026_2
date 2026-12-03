using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Contratos;

public static class Mapeos
{
    public static UsuarioDto ADto(this Usuario u) => new(u.Id, u.Nombre, u.Email, u.Roles.Select(r => r.Rol).Order().ToList(), u.Activo, u.BloqueadoHasta);
    public static CategoriaDto ADto(this CategoriaEstablecimiento c) => new(c.IdCategoriaEst, c.NombreCategoria, c.MaxDirecciones);
    public static TipoEstablecimientoDto ADto(this TipoEstablecimiento t) => new(t.IdTipoEst, t.IdCategoriaEst, t.NombreTipo, t.RequiereInternamiento, t.AlcanceAtencion, t.PerfilDirector, t.PlazoVigenciaAnios);
    public static TipoSolicitudDto ADto(this TipoSolicitud t) => new(t.IdTipoSolicitud, t.Nombre, t.Codigo, t.PlazoLegal);
    public static RequisitoDto ADto(this Requisito r) => new(r.IdRequisito, r.NombreRequisito, r.Descripcion, r.BaseLegal, r.Obligatorio, r.Formatos, r.TieneVigencia, r.IdTipoEst, r.IdTipoSolicitud, r.VersionCatalogo);
    public static TitularDto ADto(this Titular t) => new(t.IdTitular, t.TipoPersona, t.TipoDoc, t.NumeroDoc, t.Ruc, t.RazonSocial, t.DomicilioFiscal, t.Telefono, t.Correo,
        t.RepresentanteLegal is { Persona: var p } ? new(p.TipoDoc, p.NumeroDoc, p.Nombres, p.Apellidos) : null);
    public static SedeDto ADto(this Sede s) => new(s.IdSede, s.Nombre, s.Direccion, s.Departamento, s.Provincia, s.Distrito, s.Ubigeo, s.AutoridadCompetente);
    public static EstablecimientoDto ADto(this Establecimiento e) => new(e.IdEstablecimiento, e.IdTipoEst, e.Tipo.NombreTipo, e.Tipo.Categoria.NombreCategoria, e.IdTitular,
        e.Titular.RazonSocial, e.Titular.Ruc, e.CodigoIpress, e.NombreEstablecimiento, new(e.DirectorActual?.Nombres ?? "", e.DirectorActual?.NumeroColegiatura ?? ""),
        e.Servicios, e.Telefono, e.Email, e.HorarioAtencion, e.Estado, e.Sedes.OrderBy(s => s.IdSede).Select(ADto).ToList());
    public static CambioDatosDto ADto(this CambioDatos c) => new(c.IdCambio, c.Campo, c.ValorAnterior, c.ValorNuevo, c.Sustento, c.Fecha, c.Usuario);
    public static DocumentoDto ADto(this Documento d) => new(d.IdDocumento, d.IdRequisito, d.NombreRequisito, d.NombreArchivo, d.TipoDocumento, d.Emisor, d.FechaEmision, d.FechaVencimiento, d.Version, d.TamanoBytes, d.FechaCarga, d.Conforme);
    public static ObservacionDto ADto(this Observacion o) => new(o.Codigo, o.Origen, o.Descripcion, o.Severidad, o.PlazoDias, o.FechaRegistro, o.FechaLimite, o.Estado,
        o.SubsanacionFecha is { } f ? new(o.SubsanacionComentario ?? "", f, o.Evidencias.OrderBy(e => e.IdDocumento).Select(ADto).ToList()) : null,
        o.VerificacionResultado is { } r ? new(r, o.VerificacionComentario ?? "", o.VerificacionFecha!.Value, o.VerificacionUsuario ?? "") : null);
    public static ExpedienteResumen AResumen(this Solicitud x, DateOnly hoy) => new()
    {
        IdSolicitud = x.IdSolicitud, NumeroExpediente = x.NumeroExpediente, TipoSolicitud = x.TipoSolicitud.Nombre,
        Establecimiento = x.Establecimiento.NombreEstablecimiento, Sede = x.Sede.Nombre, Estado = x.Estado,
        FechaPresentacion = x.FechaPresentacion, FechaVencimientoPlazo = x.FechaVencimientoPlazo, Evaluador = x.Evaluador?.Nombre, DiasRestantes = x.DiasRestantes(hoy),
    };
    public static InspeccionDto ADto(this Inspeccion i, Solicitud x, ActaInspeccion? acta) => new(i.IdInspeccion, x.IdSolicitud, x.NumeroExpediente, x.Establecimiento.NombreEstablecimiento,
        x.Sede.Nombre, $"{x.Sede.Direccion}, {x.Sede.Distrito}", i.TipoInspeccion, i.FechaProgramada, i.Inspectores.Select(u => new InspectorDto(u.Id, u.Nombre)).ToList(),
        i.Estado, i.Motivo, i.Conclusion,
        (acta?.ListaVerificacion ?? []).Select(t => new ItemVerificacionDto(t.IdItem, t.Seccion, t.Pregunta, t.Respuesta, t.Comentario)).ToList(),
        i.Evidencias.OrderBy(e => e.IdDocumento).Select(ADto).ToList());
    public static AutorizacionDto ADto(this Autorizacion a, DateOnly hoy) => new(a.IdAutorizacion, a.NumeroAutorizacion, a.IdEstablecimiento, a.Establecimiento.NombreEstablecimiento, a.IdSede,
        a.Sede.Nombre, a.NumeroResolucion, a.FechaEmision, a.FechaVencimiento, a.ServiciosAutorizados, a.EstadoEn(hoy), a.DiasParaVencer(hoy));
}
