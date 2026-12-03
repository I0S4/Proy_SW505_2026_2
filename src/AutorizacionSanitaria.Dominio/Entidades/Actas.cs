namespace AutorizacionSanitaria.Dominio.Entidades;

// Documento de MongoDB (RNF-28): su forma varía según el tipo y los servicios del establecimiento.
public class ActaInspeccion
{
    public string Id { get; set; } = "";
    public string NumeroExpediente { get; set; } = "";
    public string TipoEstablecimiento { get; set; } = "";
    public string Categoria { get; set; } = "";
    public List<ItemVerificacion> ListaVerificacion { get; set; } = [];
    public List<HallazgoActa> Hallazgos { get; set; } = [];
    public ConclusionInspeccion? Conclusion { get; set; }
    public DateTime? FechaResultado { get; set; }
}

public class ItemVerificacion
{
    public string IdItem { get; set; } = "";
    public string Seccion { get; set; } = "";
    public string Pregunta { get; set; } = "";
    public RespuestaItem? Respuesta { get; set; }
    public string? Comentario { get; set; }
}

public class HallazgoActa
{
    public string Descripcion { get; set; } = "";
    public Severidad Severidad { get; set; }
    public int PlazoDias { get; set; }
}
