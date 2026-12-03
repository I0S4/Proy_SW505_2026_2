namespace AutorizacionSanitaria.Dominio.Entidades;

public class CategoriaEstablecimiento
{
    public int IdCategoriaEst { get; set; }
    public string NombreCategoria { get; set; } = "";
    public byte MaxDirecciones { get; set; }
}

public class TipoEstablecimiento
{
    public int IdTipoEst { get; set; }
    public int IdCategoriaEst { get; set; }
    public CategoriaEstablecimiento Categoria { get; set; } = null!;
    public string NombreTipo { get; set; } = "";
    public bool RequiereInternamiento { get; set; }
    public string AlcanceAtencion { get; set; } = "";
    public string? PerfilDirector { get; set; }
    public bool RequiereEmergencia { get; set; }
    public bool RequiereSegRadio { get; set; }
    public bool RequiereRegistroMuestras { get; set; }
    /// <summary>RF-13: años que dura la autorización.</summary>
    public int PlazoVigenciaAnios { get; set; } = 3;
}

public class TipoSolicitud
{
    public int IdTipoSolicitud { get; set; }
    public string Nombre { get; set; } = "";
    public CodigoTipoSolicitud Codigo { get; set; }
    public short PlazoLegal { get; set; }
}

public class Especialidad
{
    public int IdEspecialidad { get; set; }
    public string NombreEspecialidad { get; set; } = "";
    public string? NombreTipo { get; set; }
}

/// <summary>RF-15: una fila nunca se edita. Cambiarla es desactivarla y crear otra con una versión mayor.</summary>
public class Requisito
{
    public int IdRequisito { get; set; }
    public string NombreRequisito { get; set; } = "";
    public string? Descripcion { get; set; }
    public string? BaseLegal { get; set; }
    public bool Obligatorio { get; set; }
    public List<string> Formatos { get; set; } = [];
    public bool TieneVigencia { get; set; }
    public int IdTipoEst { get; set; }
    public int IdTipoSolicitud { get; set; }
    public int VersionCatalogo { get; set; }
    public bool Activo { get; set; } = true;
}
