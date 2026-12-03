using System.Linq.Expressions;
using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Patrones;

/// <summary>Patrón Specification: qué expedientes ve cada rol. EF Core lo traduce a SQL (RF-36).</summary>
public static class EspecificacionBandeja
{
    public static Expression<Func<Solicitud, bool>> Para(Usuario u)
    {
        int id = u.Id;
        bool admin = u.Tiene(Rol.Administrador), mesa = u.Tiene(Rol.MesaPartes), evaluador = u.Tiene(Rol.Evaluador), autoridad = u.Tiene(Rol.Autoridad);
        return x => admin
            || (mesa && (x.Estado == EstadoExpediente.Registrado || x.Estado == EstadoExpediente.EnRevisionAdmisibilidad || x.Estado == EstadoExpediente.Admitido
                || (x.Estado == EstadoExpediente.Observado && x.Observaciones.Any(o => o.Origen == OrigenObservacion.Admisibilidad && o.Estado != EstadoObservacion.Levantada))))
            || (evaluador && x.IdEvaluador == id)
            || (autoridad && (x.Estado == EstadoExpediente.EnDecision || x.Estado == EstadoExpediente.Aprobado || x.Estado == EstadoExpediente.Denegado));
    }
}
