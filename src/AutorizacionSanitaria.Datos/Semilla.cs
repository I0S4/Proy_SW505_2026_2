using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.EntityFrameworkCore;
namespace AutorizacionSanitaria.Datos;

/// <summary>Datos iniciales, iguales a los de la API simulada (frontend/src/mocks/db.ts).</summary>
public sealed class Semilla(ContextoDatos db, IHashContrasena hash, IReloj reloj)
{
    public async Task EjecutarAsync(string? adminEmail, string? adminPassword, bool demo)
    {
        if (!await db.Categorias.AnyAsync()) await CatalogosAsync();
        if (!await db.Usuarios.AnyAsync(u => u.Roles.Any(r => r.Rol == Rol.Administrador)))
        {
            if (string.IsNullOrWhiteSpace(adminEmail) || string.IsNullOrWhiteSpace(adminPassword))
                throw new InvalidOperationException("Defina ADMIN_EMAIL y ADMIN_PASSWORD para crear el primer administrador.");
            db.Add(Usuario("Administrador del sistema", adminEmail, adminPassword, Rol.Administrador));
            db.Add(new RegistroBitacora { Fecha = reloj.Ahora, Usuario = "sistema", Accion = "INICIALIZAR", Entidad = "Sistema", IdEntidad = "-", Detalle = "Catálogos iniciales y usuario administrador creados" });
            await db.SaveChangesAsync();
        }
        if (demo && !await db.Usuarios.AnyAsync(u => u.Email == "titular@demo.pe")) await DemoAsync();
    }

    private Usuario Usuario(string nombre, string email, string password, Rol rol)
    {
        var u = new Usuario { Nombre = nombre, Email = email, PasswordHash = hash.Crear(password) };
        u.AsignarRoles([rol]);
        return u;
    }

    private async Task CatalogosAsync()
    {
        CategoriaEstablecimiento Cat(string n, byte max) => new() { NombreCategoria = n, MaxDirecciones = max };
        CategoriaEstablecimiento i3 = Cat("I-3", 1), i4 = Cat("I-4", 2), ii1 = Cat("II-1", 3), iie = Cat("II-E", 3);
        db.AddRange(i3, i4, ii1, iie);
        await db.SaveChangesAsync();
        TipoEstablecimiento[] tipos =
        [
            new() { Categoria = i3, NombreTipo = "Centro médico", AlcanceAtencion = "Ambulatorio", PerfilDirector = "Médico cirujano", PlazoVigenciaAnios = 3 },
            new() { Categoria = i3, NombreTipo = "Policlínico", AlcanceAtencion = "Ambulatorio", PerfilDirector = "Médico cirujano", PlazoVigenciaAnios = 3 },
            new() { Categoria = ii1, NombreTipo = "Clínica", RequiereInternamiento = true, AlcanceAtencion = "Ambulatorio e internamiento", PerfilDirector = "Médico especialista con 5 años de experiencia", PlazoVigenciaAnios = 5 },
            new() { Categoria = iie, NombreTipo = "Clínica especializada", RequiereInternamiento = true, AlcanceAtencion = "Especializado", PerfilDirector = "Médico especialista en el área", PlazoVigenciaAnios = 5 },
        ];
        TipoSolicitud[] procedimientos =
        [
            new() { Nombre = "Autorización inicial", Codigo = CodigoTipoSolicitud.INICIAL, PlazoLegal = 30 },
            new() { Nombre = "Renovación", Codigo = CodigoTipoSolicitud.RENOVACION, PlazoLegal = 30 },
            new() { Nombre = "Modificación", Codigo = CodigoTipoSolicitud.MODIFICACION, PlazoLegal = 20 },
        ];
        db.AddRange(tipos);
        db.AddRange(procedimientos);
        foreach (var n in new[] { "Medicina general", "Pediatría", "Ginecología y obstetricia", "Cardiología", "Odontología", "Laboratorio clínico", "Diagnóstico por imágenes", "Medicina interna", "Cirugía general", "Emergencia" })
            db.Add(new Especialidad { NombreEspecialidad = n });
        await db.SaveChangesAsync();

        const string pdf = "pdf";
        (string Nombre, string Desc, string? Base, bool Oblig, string[] Formatos, bool Vig, CodigoTipoSolicitud[]? Solo)[] plantillas =
        [
            ("Solicitud con carácter de declaración jurada", "Formato firmado por el titular o su representante legal.", "D.S. 013-2006-SA, art. 8", true, [pdf], false, null),
            ("Plano de distribución arquitectónica", "Plano a escala firmado por arquitecto colegiado.", "D.S. 013-2006-SA", true, [pdf], false, [CodigoTipoSolicitud.INICIAL, CodigoTipoSolicitud.MODIFICACION]),
            ("Certificado de Inspección Técnica de Seguridad en Edificaciones", "Certificado ITSE vigente emitido por la municipalidad.", "Ley 28976", true, [pdf], true, null),
            ("Constancia de habilitación del director médico", "Emitida por el Colegio Médico del Perú.", "Ley 26842, art. 37", true, [pdf, "jpg", "png"], true, null),
            ("Copia de la autorización sanitaria anterior", "Resolución de la autorización que se renueva.", "D.S. 013-2006-SA", true, [pdf], false, [CodigoTipoSolicitud.RENOVACION]),
            ("Fotografías del local", "Fachada, sala de espera y consultorios.", null, false, ["jpg", "png"], false, null),
        ];
        foreach (var t in tipos)
            foreach (var ts in procedimientos)
                foreach (var p in plantillas.Where(p => p.Solo == null || p.Solo.Contains(ts.Codigo)))
                    db.Add(new Requisito
                    {
                        NombreRequisito = p.Nombre, Descripcion = p.Desc, BaseLegal = p.Base, Obligatorio = p.Oblig, Formatos = [.. p.Formatos], TieneVigencia = p.Vig,
                        IdTipoEst = t.IdTipoEst, IdTipoSolicitud = ts.IdTipoSolicitud, VersionCatalogo = 1,
                    });
        await db.SaveChangesAsync();
    }

    private async Task DemoAsync()
    {
        const string clave = "Demo123!";
        var titular = Usuario("Clínica San Gabriel S.A.C.", "titular@demo.pe", clave, Rol.Titular);
        db.AddRange(titular, Usuario("Nuevo titular de prueba", "titular2@demo.pe", clave, Rol.Titular), Usuario("Rosa Quispe (Mesa de partes)", "mesa@salud.gob.pe", clave, Rol.MesaPartes),
            Usuario("Dr. Carlos Medina (Evaluador)", "evaluador@salud.gob.pe", clave, Rol.Evaluador), Usuario("Lic. Ana Torres (Inspectora)", "inspector@salud.gob.pe", clave, Rol.Inspector),
            Usuario("Ing. Luis Rojas (Inspector)", "inspector2@salud.gob.pe", clave, Rol.Inspector), Usuario("Dra. Elena Vargas (Autoridad)", "autoridad@salud.gob.pe", clave, Rol.Autoridad));
        await db.SaveChangesAsync();
        var hoy = reloj.Hoy;
        var gabriel = new Establecimiento
        {
            Tipo = await db.Tipos.FirstAsync(t => t.NombreTipo == "Policlínico"), CodigoIpress = "00012345", CodigoIpressValidado = true, NombreEstablecimiento = "Policlínico San Gabriel",
            Servicios = ["Medicina general", "Pediatría", "Odontología"], Telefono = "014711234", Email = "contacto@sangabriel.pe", HorarioAtencion = "Lun-Sáb 8:00-20:00", Estado = EstadoEstablecimiento.Autorizado,
            Sedes = [new Sede { Nombre = "Sede principal", Direccion = "Av. Arequipa 1450", Departamento = "Lima", Provincia = "Lima", Distrito = "Lince", Ubigeo = "150116", AutoridadCompetente = "DIRIS Lima Centro" }],
            Titular = new Titular
            {
                IdUsuario = titular.Id, TipoPersona = TipoPersona.JURIDICA, TipoDoc = TipoDocumentoIdentidad.RUC, NumeroDoc = "20100047218", Ruc = "20100047218", RazonSocial = "Clínica San Gabriel S.A.C.",
                DomicilioFiscal = "Av. Arequipa 1450, Lince, Lima", Telefono = "014711234", Correo = "titular@demo.pe",
                RepresentanteLegal = new RepresentanteLegal { Persona = new Persona { TipoDoc = TipoDocumentoIdentidad.DNI, NumeroDoc = "41234567", Nombres = "Jorge", Apellidos = "Salazar Pérez" } },
            },
        };
        gabriel.NombrarDirector("Dra. Patricia Huamán", "045678", hoy);
        var misti = new Establecimiento
        {
            Tipo = await db.Tipos.FirstAsync(t => t.NombreTipo == "Clínica"), CodigoIpress = "00023456", CodigoIpressValidado = true, NombreEstablecimiento = "Clínica Misti",
            Servicios = ["Medicina interna", "Cirugía general", "Emergencia", "Diagnóstico por imágenes"], Telefono = "054221100", HorarioAtencion = "24 horas", Estado = EstadoEstablecimiento.Autorizado,
            Sedes = [new Sede { Nombre = "Sede Cercado", Direccion = "Av. Ejército 820", Departamento = "Arequipa", Provincia = "Arequipa", Distrito = "Yanahuara", Ubigeo = "040126", AutoridadCompetente = "GERESA Arequipa" }],
            Titular = new Titular
            {
                TipoPersona = TipoPersona.JURIDICA, TipoDoc = TipoDocumentoIdentidad.RUC, NumeroDoc = "20512345671", Ruc = "20512345671", RazonSocial = "Servicios Médicos del Sur S.A.",
                DomicilioFiscal = "Calle Mercaderes 210, Arequipa", Correo = "contacto@medsur.pe",
            },
        };
        misti.NombrarDirector("Dr. Raúl Chávez", "032211", hoy);
        db.AddRange(
            new Autorizacion { NumeroAutorizacion = "AS-2023-000154", Establecimiento = gabriel, Sede = gabriel.Sedes[0], NumeroResolucion = "RD-0154-2023-DIRIS-LC", FechaEmision = hoy.AddDays(60 - 3 * 365), FechaVencimiento = hoy.AddDays(60), ServiciosAutorizados = [.. gabriel.Servicios] },
            new Autorizacion { NumeroAutorizacion = "AS-2024-000311", Establecimiento = misti, Sede = misti.Sedes[0], NumeroResolucion = "RG-0311-2024-GERESA-AR", FechaEmision = hoy.AddDays(-400), FechaVencimiento = hoy.AddDays(5 * 365 - 400), ServiciosAutorizados = [.. misti.Servicios] });
        await db.SaveChangesAsync();
    }
}
