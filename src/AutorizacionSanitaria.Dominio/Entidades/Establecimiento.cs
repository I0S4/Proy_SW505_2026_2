namespace AutorizacionSanitaria.Dominio.Entidades;

public class Establecimiento
{
    public int IdEstablecimiento { get; set; }
    public int IdTipoEst { get; set; }
    public TipoEstablecimiento Tipo { get; set; } = null!;
    public int IdTitular { get; set; }
    public Titular Titular { get; set; } = null!;
    public string? CodigoIpress { get; set; }
    /// <summary>false si RENIPRESS no respondió al registrar (RNF-18): queda por validar.</summary>
    public bool CodigoIpressValidado { get; set; }
    public string NombreEstablecimiento { get; set; } = "";
    public List<string> Servicios { get; set; } = [];
    public string? Telefono { get; set; }
    public string? Email { get; set; }
    public string? HorarioAtencion { get; set; }
    public short? NumeroAmbientes { get; set; }
    public decimal? AreaTotalM2 { get; set; }
    public EstadoEstablecimiento Estado { get; set; }
    public DateOnly? FechaInicioActividades { get; set; }
    public List<Sede> Sedes { get; set; } = [];
    public List<DirectorEstablecimiento> Directores { get; set; } = [];

    public ProfesionalSalud? DirectorActual => Directores.FirstOrDefault(d => d.FechaFin == null)?.Profesional;

    /// <summary>Cierra el periodo del director anterior (se conserva) y abre el del nuevo.</summary>
    public void NombrarDirector(string nombres, string colegiatura, DateOnly hoy)
    {
        foreach (var d in Directores.Where(d => d.FechaFin == null)) d.FechaFin = hoy;
        Directores.Add(new DirectorEstablecimiento
        {
            Profesional = new ProfesionalSalud { Nombres = nombres, NumeroColegiatura = colegiatura },
            FechaInicio = hoy,
        });
    }
}

public class DirectorEstablecimiento
{
    public int IdEstablecimiento { get; set; }
    public int IdProfesional { get; set; }
    public ProfesionalSalud Profesional { get; set; } = null!;
    public DateOnly FechaInicio { get; set; }
    public DateOnly? FechaFin { get; set; }
}

public class Sede
{
    public int IdSede { get; set; }
    public int IdEstablecimiento { get; set; }
    public string Nombre { get; set; } = "";
    public string Direccion { get; set; } = "";
    public string Departamento { get; set; } = "";
    public string Provincia { get; set; } = "";
    public string Distrito { get; set; } = "";
    public string Ubigeo { get; set; } = "";
    public string AutoridadCompetente { get; set; } = "";
}

public class CambioDatos
{
    public int IdCambio { get; set; }
    public int IdEstablecimiento { get; set; }
    public CampoCambio Campo { get; set; }
    public string ValorAnterior { get; set; } = "";
    public string ValorNuevo { get; set; } = "";
    public string Sustento { get; set; } = "";
    public DateTime Fecha { get; set; }
    public string Usuario { get; set; } = "";
}
