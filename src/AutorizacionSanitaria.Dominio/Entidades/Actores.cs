namespace AutorizacionSanitaria.Dominio.Entidades;

public class Usuario
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public List<UsuarioRol> Roles { get; set; } = [];
    public bool Activo { get; set; } = true;
    public int IntentosFallidos { get; set; }
    public DateTime? BloqueadoHasta { get; set; }

    public bool Tiene(Rol rol) => Roles.Any(r => r.Rol == rol);
    public bool EsInterno => Roles.Any(r => r.Rol != Rol.Titular);
    public void AsignarRoles(IEnumerable<Rol> roles)
    {
        var nuevos = roles.Distinct().ToList();
        Roles.RemoveAll(r => !nuevos.Contains(r.Rol));
        foreach (var rol in nuevos.Where(r => !Tiene(r)).ToList()) Roles.Add(new UsuarioRol { Rol = rol });
    }
}

public class UsuarioRol
{
    public int IdUsuario { get; set; }
    public Rol Rol { get; set; }
}

public class Persona
{
    public int IdPersona { get; set; }
    public TipoDocumentoIdentidad TipoDoc { get; set; }
    public string NumeroDoc { get; set; } = "";
    public string Nombres { get; set; } = "";
    public string Apellidos { get; set; } = "";
    public DateOnly? FechaNacimiento { get; set; }
    public string? Telefono { get; set; }
    public string? Correo { get; set; }
    public string? Direccion { get; set; }
}

public class RepresentanteLegal
{
    public int IdRepresentanteLegal { get; set; }
    public int IdPersona { get; set; }
    public Persona Persona { get; set; } = null!;
}

public class Titular
{
    public int IdTitular { get; set; }
    public int? IdUsuario { get; set; }
    public TipoPersona TipoPersona { get; set; }
    public TipoDocumentoIdentidad TipoDoc { get; set; }
    public string NumeroDoc { get; set; } = "";
    public string Ruc { get; set; } = "";
    public string RazonSocial { get; set; } = "";
    public string DomicilioFiscal { get; set; } = "";
    public string? Telefono { get; set; }
    public string Correo { get; set; } = "";
    public int? IdRepresentanteLegal { get; set; }
    public RepresentanteLegal? RepresentanteLegal { get; set; }
}

public class ProfesionalSalud
{
    public int IdProfesional { get; set; }
    public int? IdPersona { get; set; }
    public int? IdEspecialidad { get; set; }
    public string Nombres { get; set; } = "";
    public string NumeroColegiatura { get; set; } = "";
    public DateOnly? FechaVigenciaHabilitacion { get; set; }
}
