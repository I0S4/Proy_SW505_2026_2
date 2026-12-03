using System.Text.RegularExpressions;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
namespace AutorizacionSanitaria.Datos;

/// <summary>Esquema SQL Server. Los nombres siguen el Modelo Físico (tablas y columnas en snake_case).</summary>
public class ContextoDatos(DbContextOptions<ContextoDatos> opciones) : DbContext(opciones)
{
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<CategoriaEstablecimiento> Categorias => Set<CategoriaEstablecimiento>();
    public DbSet<TipoEstablecimiento> Tipos => Set<TipoEstablecimiento>();
    public DbSet<TipoSolicitud> TiposSolicitud => Set<TipoSolicitud>();
    public DbSet<Especialidad> Especialidades => Set<Especialidad>();
    public DbSet<Requisito> Requisitos => Set<Requisito>();
    public DbSet<Titular> Titulares => Set<Titular>();
    public DbSet<Establecimiento> Establecimientos => Set<Establecimiento>();
    public DbSet<CambioDatos> Cambios => Set<CambioDatos>();
    public DbSet<Solicitud> Solicitudes => Set<Solicitud>();
    public DbSet<Documento> Documentos => Set<Documento>();
    public DbSet<Autorizacion> Autorizaciones => Set<Autorizacion>();
    public DbSet<RegistroBitacora> Bitacora => Set<RegistroBitacora>();

    public static string NombreSecuencia(Secuencia s) => $"seq_{s.ToString().ToLowerInvariant()}";

    private sealed class Utc() : ValueConverter<DateTime, DateTime>(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    protected override void ConfigureConventions(ModelConfigurationBuilder c)
    {
        c.Properties<DateTime>().HaveConversion<Utc>().HaveColumnType("datetime2(3)");
        c.Properties<string>().HaveMaxLength(200);
        c.Properties<decimal>().HavePrecision(10, 2);
    }

    protected override void OnModelCreating(ModelBuilder m)
    {
        m.HasSequence<int>(NombreSecuencia(Secuencia.Expediente));
        m.HasSequence<int>(NombreSecuencia(Secuencia.Autorizacion));
        m.HasSequence<int>(NombreSecuencia(Secuencia.Catalogo)).StartsAt(2); // la semilla es la versión 1

        // ---- Seguridad ----
        m.Entity<Usuario>(e =>
        {
            e.ToTable("Usuario").HasKey(x => x.Id);
            e.Property(x => x.Nombre).HasMaxLength(150);
            e.Property(x => x.Email).HasMaxLength(100);
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.PasswordHash).HasMaxLength(500);
            e.HasMany(x => x.Roles).WithOne().HasForeignKey(r => r.IdUsuario).OnDelete(DeleteBehavior.Cascade);
            e.Ignore(x => x.EsInterno);
        });
        m.Entity<UsuarioRol>().ToTable("Usuario_rol").HasKey(x => new { x.IdUsuario, x.Rol });

        // ---- Catálogos (M3) ----
        m.Entity<CategoriaEstablecimiento>(e => { e.ToTable("Categoria_establecimiento").HasKey(x => x.IdCategoriaEst); e.Property(x => x.NombreCategoria).HasMaxLength(50); });
        m.Entity<TipoEstablecimiento>(e =>
        {
            e.ToTable("Tipo_establecimiento").HasKey(x => x.IdTipoEst);
            e.Property(x => x.NombreTipo).HasMaxLength(150);
            e.HasIndex(x => x.NombreTipo).IsUnique();
            e.Property(x => x.AlcanceAtencion).HasMaxLength(30);
            e.HasOne(x => x.Categoria).WithMany().HasForeignKey(x => x.IdCategoriaEst);
        });
        m.Entity<TipoSolicitud>(e => { e.ToTable("Tipo_solicitud").HasKey(x => x.IdTipoSolicitud); e.Property(x => x.Nombre).HasMaxLength(100); e.HasIndex(x => x.Codigo).IsUnique(); });
        m.Entity<Especialidad>(e => { e.ToTable("Catalogo_especialidad").HasKey(x => x.IdEspecialidad); e.Property(x => x.NombreEspecialidad).HasMaxLength(100); e.Property(x => x.NombreTipo).HasMaxLength(50); });
        m.Entity<Requisito>(e =>
        {
            e.ToTable("Catalogo_requisito").HasKey(x => x.IdRequisito);
            e.Property(x => x.NombreRequisito).HasMaxLength(150);
            e.Property(x => x.Descripcion).HasMaxLength(1000);
            e.Property(x => x.BaseLegal).HasMaxLength(100);
            e.Property(x => x.Formatos).HasMaxLength(500);
            e.HasOne<TipoEstablecimiento>().WithMany().HasForeignKey(x => x.IdTipoEst);
            e.HasOne<TipoSolicitud>().WithMany().HasForeignKey(x => x.IdTipoSolicitud);
            e.HasIndex(x => new { x.IdTipoEst, x.IdTipoSolicitud, x.Activo });
        });

        // ---- Actores y establecimientos (M1) ----
        m.Entity<Persona>(e =>
        {
            e.ToTable("Persona").HasKey(x => x.IdPersona);
            e.Property(x => x.NumeroDoc).HasMaxLength(20);
            e.Property(x => x.Nombres).HasMaxLength(100);
            e.Property(x => x.Apellidos).HasMaxLength(100);
            e.Property(x => x.Telefono).HasMaxLength(20);
            e.Property(x => x.Correo).HasMaxLength(100);
            e.Property(x => x.Direccion).HasMaxLength(250);
        });
        m.Entity<RepresentanteLegal>(e => { e.ToTable("Representante_legal").HasKey(x => x.IdRepresentanteLegal); e.HasOne(x => x.Persona).WithMany().HasForeignKey(x => x.IdPersona); });
        m.Entity<Titular>(e =>
        {
            e.ToTable("Titular").HasKey(x => x.IdTitular);
            e.Property(x => x.Ruc).HasColumnType("char(11)");
            e.HasIndex(x => x.Ruc).IsUnique();
            e.HasIndex(x => x.IdUsuario).IsUnique();
            e.Property(x => x.NumeroDoc).HasMaxLength(20);
            e.Property(x => x.DomicilioFiscal).HasMaxLength(250);
            e.Property(x => x.Telefono).HasMaxLength(20);
            e.Property(x => x.Correo).HasMaxLength(100);
            e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.IdUsuario);
            e.HasOne(x => x.RepresentanteLegal).WithMany().HasForeignKey(x => x.IdRepresentanteLegal);
        });
        m.Entity<ProfesionalSalud>(e =>
        {
            e.ToTable("Profesional_salud").HasKey(x => x.IdProfesional);
            e.Property(x => x.Nombres).HasMaxLength(100);
            e.Property(x => x.NumeroColegiatura).HasMaxLength(20);
            e.HasOne<Persona>().WithMany().HasForeignKey(x => x.IdPersona);
            e.HasOne<Especialidad>().WithMany().HasForeignKey(x => x.IdEspecialidad);
        });
        m.Entity<Establecimiento>(e =>
        {
            e.ToTable("Establecimiento").HasKey(x => x.IdEstablecimiento);
            e.Property(x => x.CodigoIpress).HasMaxLength(20);
            e.HasIndex(x => x.CodigoIpress).IsUnique();
            e.HasIndex(x => x.NombreEstablecimiento);
            e.Property(x => x.Servicios).HasMaxLength(-1);
            e.Property(x => x.Telefono).HasMaxLength(20);
            e.Property(x => x.Email).HasMaxLength(100);
            e.Property(x => x.HorarioAtencion).HasMaxLength(100);
            e.HasOne(x => x.Tipo).WithMany().HasForeignKey(x => x.IdTipoEst);
            e.HasOne(x => x.Titular).WithMany().HasForeignKey(x => x.IdTitular);
            e.HasMany(x => x.Sedes).WithOne().HasForeignKey(s => s.IdEstablecimiento);
            e.HasMany(x => x.Directores).WithOne().HasForeignKey(d => d.IdEstablecimiento);
            e.Ignore(x => x.DirectorActual);
        });
        m.Entity<DirectorEstablecimiento>(e => { e.ToTable("DirectorxEstablecimiento").HasKey(x => new { x.IdEstablecimiento, x.IdProfesional }); e.HasOne(x => x.Profesional).WithMany().HasForeignKey(x => x.IdProfesional); });
        m.Entity<Sede>(e =>
        {
            e.ToTable("Sede").HasKey(x => x.IdSede);
            e.Property(x => x.Nombre).HasMaxLength(100);
            e.Property(x => x.Direccion).HasMaxLength(250);
            e.Property(x => x.Departamento).HasMaxLength(50);
            e.Property(x => x.Provincia).HasMaxLength(50);
            e.Property(x => x.Distrito).HasMaxLength(50);
            e.HasIndex(x => x.Distrito);
            e.Property(x => x.Ubigeo).HasColumnType("char(6)");
            e.Property(x => x.AutoridadCompetente).HasMaxLength(100);
        });
        m.Entity<CambioDatos>(e =>
        {
            e.ToTable("Cambio_datos").HasKey(x => x.IdCambio);
            e.Property(x => x.ValorAnterior).HasMaxLength(-1);
            e.Property(x => x.ValorNuevo).HasMaxLength(500);
            e.Property(x => x.Sustento).HasMaxLength(1000);
            e.HasOne<Establecimiento>().WithMany().HasForeignKey(x => x.IdEstablecimiento);
        });

        // ---- Trámite (M2, M4 a M7) ----
        m.Entity<Solicitud>(e =>
        {
            e.ToTable("Solicitud").HasKey(x => x.IdSolicitud);
            e.Property(x => x.NumeroExpediente).HasMaxLength(20);
            e.HasIndex(x => x.NumeroExpediente).IsUnique();
            e.Property(x => x.Version).IsRowVersion();
            e.HasOne(x => x.Establecimiento).WithMany().HasForeignKey(x => x.IdEstablecimiento);
            e.HasOne(x => x.Sede).WithMany().HasForeignKey(x => x.IdSede);
            e.HasOne(x => x.TipoSolicitud).WithMany().HasForeignKey(x => x.IdTipoSolicitud);
            e.HasOne(x => x.Evaluador).WithMany().HasForeignKey(x => x.IdEvaluador);
            e.HasOne<Usuario>().WithMany().HasForeignKey(x => x.IdUsuarioSolicitante);
            e.HasOne<Autorizacion>().WithMany().HasForeignKey(x => x.IdAutorizacionAnterior);
            e.HasMany(x => x.Requisitos).WithOne().HasForeignKey(r => r.IdSolicitud);
            e.HasMany(x => x.Documentos).WithOne().HasForeignKey(d => d.IdSolicitud);
            e.HasMany(x => x.Observaciones).WithOne().HasForeignKey(o => o.IdSolicitud);
            e.HasMany(x => x.Inspecciones).WithOne().HasForeignKey(i => i.IdSolicitud);
            e.HasMany(x => x.Historial).WithOne().HasForeignKey(h => h.IdSolicitud);
            e.HasOne(x => x.InformeTecnico).WithOne().HasForeignKey<InformeTecnico>(i => i.IdSolicitud);
            e.HasOne(x => x.Decision).WithOne().HasForeignKey<Decision>(d => d.IdSolicitud);
            // Una solicitud en trámite por sede, incluso con dos envíos simultáneos.
            e.HasIndex(x => x.IdSede, "ux_solicitud_en_tramite").IsUnique().HasFilter("[estado] <> 'Aprobado' AND [estado] <> 'Denegado'");
            e.HasIndex(x => x.Estado);
        });
        m.Entity<SolicitudRequisito>(e => { e.ToTable("SolicitudxRequisito").HasKey(x => new { x.IdSolicitud, x.IdRequisito }); e.HasOne(x => x.Requisito).WithMany().HasForeignKey(x => x.IdRequisito); });
        m.Entity<CambioEstado>(e => { e.ToTable("Cambio_estado").HasKey(x => x.IdCambioEstado); e.Property(x => x.Motivo).HasMaxLength(600); });
        m.Entity<Documento>(e =>
        {
            e.ToTable("Documento").HasKey(x => x.IdDocumento);
            e.Property(x => x.TipoDocumento).HasMaxLength(50);
            e.Property(x => x.ComentarioEvaluacion).HasMaxLength(500);
            e.HasOne<Requisito>().WithMany().HasForeignKey(x => x.IdRequisito);
            e.HasIndex(x => x.FechaVencimiento);
        });
        m.Entity<Observacion>(e =>
        {
            e.ToTable("Observacion").HasKey(x => x.Id);
            e.Property(x => x.IdActa).HasColumnType("char(24)");
            e.Property(x => x.Descripcion).HasMaxLength(1000);
            e.Property(x => x.SubsanacionComentario).HasMaxLength(2000);
            e.Property(x => x.VerificacionComentario).HasMaxLength(1000);
            e.HasMany(x => x.Evidencias).WithOne().HasForeignKey(d => d.IdObservacion);
        });
        m.Entity<Inspeccion>(e =>
        {
            e.ToTable("Programacion_inspeccion").HasKey(x => x.IdInspeccion);
            e.Property(x => x.IdActa).HasColumnType("char(24)");
            e.Property(x => x.Motivo).HasMaxLength(500);
            e.HasOne<Establecimiento>().WithMany().HasForeignKey(x => x.IdEstablecimiento);
            e.HasMany(x => x.Evidencias).WithOne().HasForeignKey(d => d.IdInspeccion);
            e.HasMany(x => x.Inspectores).WithMany().UsingEntity<Dictionary<string, object>>("InspeccionxInspector",
                r => r.HasOne<Usuario>().WithMany().HasForeignKey("IdUsuario"), l => l.HasOne<Inspeccion>().WithMany().HasForeignKey("IdInspeccion"));
        });
        m.Entity<InformeTecnico>(e => { e.ToTable("Informe_tecnico").HasKey(x => x.IdSolicitud); e.Property(x => x.Resumen).HasMaxLength(4000); e.Property(x => x.Recomendaciones).HasMaxLength(2000); });
        m.Entity<Decision>(e => { e.ToTable("Decision").HasKey(x => x.IdSolicitud); e.Property(x => x.Fundamento).HasMaxLength(4000); e.Property(x => x.NumeroResolucion).HasMaxLength(50); });

        // ---- M8 y bitácora ----
        m.Entity<Autorizacion>(e =>
        {
            e.ToTable("Autorizacion").HasKey(x => x.IdAutorizacion);
            e.Property(x => x.NumeroAutorizacion).HasMaxLength(20);
            e.HasIndex(x => x.NumeroAutorizacion).IsUnique();
            e.Property(x => x.NumeroResolucion).HasMaxLength(50);
            e.Property(x => x.ServiciosAutorizados).HasMaxLength(-1);
            e.HasOne(x => x.Establecimiento).WithMany().HasForeignKey(x => x.IdEstablecimiento);
            e.HasOne(x => x.Sede).WithMany().HasForeignKey(x => x.IdSede);
            e.HasIndex(x => x.FechaVencimiento);
        });
        m.Entity<RegistroBitacora>(e =>
        {
            e.ToTable("Bitacora", t => t.HasTrigger("tr_bitacora_inalterable")).HasKey(x => x.Id);
            e.Property(x => x.Usuario).HasMaxLength(100);
            e.Property(x => x.Accion).HasMaxLength(50);
            e.Property(x => x.Entidad).HasMaxLength(50);
            e.Property(x => x.IdEntidad).HasMaxLength(50);
            e.Property(x => x.Detalle).HasMaxLength(500);
            e.Property(x => x.Ip).HasMaxLength(50);
            e.HasIndex(x => x.Fecha);
        });

        foreach (var t in m.Model.GetEntityTypes())
        {
            foreach (var p in t.GetProperties())
            {
                p.SetColumnName(p.Name == "Id" ? $"id_{Snake(t.GetTableName()!)}" : Snake(p.Name));
                var tipo = Nullable.GetUnderlyingType(p.ClrType) ?? p.ClrType;
                if (!tipo.IsEnum) continue;
                p.SetProviderClrType(typeof(string));
                p.SetMaxLength(30);
            }
            foreach (var fk in t.GetForeignKeys())
                if (t.ClrType != typeof(UsuarioRol)) fk.DeleteBehavior = DeleteBehavior.Restrict;
        }
    }

    private static string Snake(string n) => Regex.Replace(n, "(?<=[a-z0-9])([A-Z])", "_$1").ToLowerInvariant();
}
