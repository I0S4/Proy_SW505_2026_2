using AutorizacionSanitaria.Dominio.Entidades;
namespace AutorizacionSanitaria.Negocio.Patrones;

/// <summary>Patrón Builder: arma la lista de verificación por partes según el establecimiento (RF-22).</summary>
public sealed class ConstructorListaVerificacion
{
    private readonly List<ItemVerificacion> _items = [];

    private ConstructorListaVerificacion Agregar(string seccion, params string[] preguntas)
    {
        foreach (var p in preguntas) _items.Add(new ItemVerificacion { IdItem = $"IT-{_items.Count + 1}", Seccion = seccion, Pregunta = p });
        return this;
    }

    public ConstructorListaVerificacion ConBase() => this
        .Agregar("Infraestructura", "La señalización de rutas de evacuación es visible",
            "Los servicios higiénicos son accesibles para personas con discapacidad",
            "La distribución de ambientes coincide con el plano presentado")
        .Agregar("Recursos humanos", "El director médico está presente o designó reemplazo",
            "El personal asistencial cuenta con habilitación vigente")
        .Agregar("Equipamiento", "Los equipos biomédicos tienen mantenimiento vigente")
        .Agregar("Bioseguridad", "Existe manejo diferenciado de residuos sólidos hospitalarios",
            "Se cuenta con lavamanos e insumos de higiene en cada consultorio")
        .Agregar("Documentación", "Se exhibe la relación de servicios y horario de atención");

    public ConstructorListaVerificacion ConTipo(TipoEstablecimiento t)
    {
        if (t.RequiereInternamiento)
            Agregar("Internamiento", "Las salas de hospitalización cumplen el área mínima por cama",
                "Existe estación de enfermería por cada unidad de hospitalización");
        if (t.RequiereInternamiento || t.RequiereEmergencia)
            Agregar("Emergencia", "El tópico de emergencia cuenta con coche de paro equipado");
        return this;
    }

    public ConstructorListaVerificacion ConServicios(TipoEstablecimiento t, IReadOnlyCollection<string> servicios)
    {
        if (t.RequiereSegRadio || servicios.Contains("Diagnóstico por imágenes"))
            Agregar("Radiología", "Cuenta con licencia del IPEN y blindaje en sala de rayos X");
        if (t.RequiereRegistroMuestras || servicios.Contains("Laboratorio clínico"))
            Agregar("Laboratorio", "Lleva registro de toma y procesamiento de muestras");
        return this;
    }

    public List<ItemVerificacion> Construir() => _items;

    public static List<ItemVerificacion> Para(Establecimiento e) =>
        new ConstructorListaVerificacion().ConBase().ConTipo(e.Tipo).ConServicios(e.Tipo, e.Servicios).Construir();
}
