using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M3 · CUS-05 · RF-13 a RF-15.</summary>
public sealed class CatalogoServicio(ICatalogoRepositorio catalogo, IUnidadDeTrabajo uow, Confirmador confirmador)
{
    public async Task<List<CategoriaDto>> CategoriasAsync() => (await catalogo.CategoriasAsync()).Select(c => c.ADto()).ToList();
    public async Task<List<TipoEstablecimientoDto>> TiposAsync() => (await catalogo.TiposAsync()).Select(t => t.ADto()).ToList();
    public async Task<List<TipoSolicitudDto>> TiposSolicitudAsync() => (await catalogo.TiposSolicitudAsync()).Select(t => t.ADto()).ToList();
    public async Task<List<EspecialidadDto>> EspecialidadesAsync() => (await catalogo.EspecialidadesAsync()).Select(e => new EspecialidadDto(e.IdEspecialidad, e.NombreEspecialidad)).ToList();
    public async Task<List<RequisitoDto>> RequisitosAsync(int? idTipoEst, int? idTipoSolicitud) =>
        (await catalogo.RequisitosVigentesAsync(idTipoEst, idTipoSolicitud)).Select(r => r.ADto()).ToList();

    public async Task<TipoEstablecimientoDto> ActualizarTipoAsync(int id, TipoActualizar b)
    {
        var t = await catalogo.TipoAsync(id) ?? throw new NoEncontradoException();
        new Validador().Si(b.PlazoVigenciaAnios is < 1 or > 10, "plazoVigenciaAnios", "El plazo de vigencia debe estar entre 1 y 10 años.").Lanzar();
        t.PlazoVigenciaAnios = b.PlazoVigenciaAnios;
        confirmador.Auditar("MODIFICAR", "TipoEstablecimiento", () => id, $"Vigencia: {b.PlazoVigenciaAnios} años");
        await confirmador.GuardarAsync();
        return t.ADto();
    }

    public async Task<RequisitoDto> CrearRequisitoAsync(RequisitoGuardar b)
    {
        await ValidarAsync(b);
        var r = await NuevoAsync(b);
        confirmador.Auditar("CREAR", "Requisito", () => r.IdRequisito, $"Catálogo v{r.VersionCatalogo}");
        await confirmador.GuardarAsync();
        return r.ADto();
    }

    /// <summary>RF-15: no modifica la fila; la desactiva y crea otra con versión mayor.</summary>
    public async Task<RequisitoDto> ActualizarRequisitoAsync(int id, RequisitoGuardar b)
    {
        var anterior = await catalogo.RequisitoVigenteAsync(id) ?? throw new NoEncontradoException();
        await ValidarAsync(b);
        anterior.Activo = false;
        var r = await NuevoAsync(b);
        confirmador.Auditar("MODIFICAR", "Requisito", () => r.IdRequisito, $"Reemplaza {id}; catálogo v{r.VersionCatalogo}");
        await confirmador.GuardarAsync();
        return r.ADto();
    }

    public async Task EliminarRequisitoAsync(int id)
    {
        var r = await catalogo.RequisitoVigenteAsync(id) ?? throw new NoEncontradoException();
        r.Activo = false;
        confirmador.Auditar("DESACTIVAR", "Requisito", () => id);
        await confirmador.GuardarAsync();
    }

    private async Task<Requisito> NuevoAsync(RequisitoGuardar b)
    {
        var r = new Requisito
        {
            NombreRequisito = b.NombreRequisito!.Trim(), Descripcion = Limpio(b.Descripcion), BaseLegal = Limpio(b.BaseLegal), Obligatorio = b.Obligatorio,
            Formatos = b.Formatos!.Select(f => f.Trim().TrimStart('.').ToLowerInvariant()).Distinct().ToList(), TieneVigencia = b.TieneVigencia,
            IdTipoEst = b.IdTipoEst, IdTipoSolicitud = b.IdTipoSolicitud, VersionCatalogo = await uow.SiguienteAsync(Secuencia.Catalogo),
        };
        uow.Agregar(r);
        return r;
    }
    private static string? Limpio(string? t) => string.IsNullOrWhiteSpace(t) ? null : t.Trim();

    private async Task ValidarAsync(RequisitoGuardar b) => new Validador()
        .Texto(b.NombreRequisito, 150, "nombreRequisito", "El nombre es obligatorio.").Maximo(b.Descripcion, 1000, "descripcion").Maximo(b.BaseLegal, 100, "baseLegal")
        .Si(b.Formatos is not { Count: > 0 } || b.Formatos.Any(string.IsNullOrWhiteSpace), "formatos", "Indique al menos un formato aceptado.")
        .Si(await catalogo.TipoAsync(b.IdTipoEst) == null, "idTipoEst", "Tipo de establecimiento no válido.")
        .Si(await catalogo.TipoSolicitudAsync(b.IdTipoSolicitud) == null, "idTipoSolicitud", "Procedimiento no válido.").Lanzar();
}
