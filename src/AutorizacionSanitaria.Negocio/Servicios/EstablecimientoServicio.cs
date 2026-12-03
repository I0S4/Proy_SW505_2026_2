using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Dominio.Estados;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Patrones;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M1 y M8 · CUS-04, CUS-18, CUS-24 · RF-02 a RF-06, RF-34, RF-35.</summary>
public sealed class EstablecimientoServicio(IEstablecimientoRepositorio repo, ICatalogoRepositorio catalogo, ISolicitudRepositorio solicitudes, IAutorizacionRepositorio autorizaciones,
    IServicioRenipress renipress, IUnidadDeTrabajo uow, Confirmador confirmador, Acceso acceso, AsignadorAutoridad autoridad)
{
    public async Task<List<EstablecimientoDto>> BuscarAsync(FiltroEstablecimientos f) => (await repo.BuscarAsync(f)).Select(e => e.ADto()).ToList();
    public async Task<EstablecimientoDto> ObtenerAsync(int id) => (await acceso.EstablecimientoAsync(id)).ADto();
    public async Task<List<EstablecimientoDto>> MiosAsync() =>
        await acceso.TitularAsync() is { } t ? (await repo.DeTitularAsync(t.IdTitular)).Select(e => e.ADto()).ToList() : [];

    public async Task<ValidacionRenipress> ValidarRenipressAsync(string? codigo)
    {
        var r = await ConsultarRenipressAsync(codigo ?? "");
        confirmador.Auditar("VALIDAR_RENIPRESS", "Establecimiento", () => r.Codigo.Length > 20 ? "-" : r.Codigo, r.Valido ? "válido" : r.Mensaje);
        await confirmador.GuardarAsync();
        return r;
    }

    private async Task<ValidacionRenipress> ConsultarRenipressAsync(string codigo)
    {
        if (!Validador.EsCodigoRenipress(codigo)) return new(codigo, false, "El código debe tener 8 dígitos.");
        if (await repo.ExisteCodigoIpressAsync(codigo)) return new(codigo, false, "El código ya está asociado a otro establecimiento del sistema.");
        var r = await renipress.ValidarAsync(codigo);
        if (r.NoDisponible) return new(codigo, false, "El servicio RENIPRESS no respondió. Puede continuar; el código se validará después.", null, true);
        return r.Valido ? new(codigo, true, "Código válido en RENIPRESS.", r.NombreRegistrado) : new(codigo, false, "El código no figura en RENIPRESS.");
    }

    public async Task<EstablecimientoDto> RegistrarAsync(EstablecimientoGuardar b)
    {
        var titular = await acceso.TitularAsync() ?? throw new ReglaNegocioException("Primero registre sus datos de titular (CUS-03).");
        var tipo = await catalogo.TipoAsync(b.IdTipoEst);
        var v = new Validador()
            .Texto(b.NombreEstablecimiento, 200, "nombreEstablecimiento", "El nombre comercial es obligatorio.")
            .Si(tipo == null, "idTipoEst", "Seleccione el tipo de establecimiento.")
            .Si(!Validador.EsCodigoRenipress(b.CodigoIpress), "codigoIpress", "El código RENIPRESS debe tener 8 dígitos.")
            .Texto(b.DirectorMedico?.Nombres, 100, "directorMedico", "Indique el director médico y su colegiatura.")
            .Texto(b.DirectorMedico?.NumeroColegiatura, 20, "directorMedico", "Indique el director médico y su colegiatura.")
            .Si(b.Servicios is not { Count: > 0 } || b.Servicios.Any(string.IsNullOrWhiteSpace), "servicios", "Indique al menos un servicio.")
            .Si(b.Sedes is not { Count: > 0 }, "sedes", "Registre al menos una sede.")
            .Maximo(b.Telefono, 20, "telefono").Maximo(b.Email, 100, "email").Maximo(b.HorarioAtencion, 100, "horarioAtencion");
        for (var i = 0; i < (b.Sedes?.Count ?? 0); i++) ValidarSede(v, b.Sedes![i], $"sedes[{i}].");
        v.Lanzar();
        if (b.Sedes!.Count > tipo!.Categoria.MaxDirecciones)
            throw new ValidacionException($"La categoría {tipo.Categoria.NombreCategoria} admite como máximo {tipo.Categoria.MaxDirecciones} sede(s).");

        // CUS-24 (include): si RENIPRESS no responde se registra igual y queda por validar (RNF-18).
        var r = await ConsultarRenipressAsync(b.CodigoIpress!);
        confirmador.Auditar("VALIDAR_RENIPRESS", "Establecimiento", () => r.Codigo, r.Valido ? "válido" : r.Mensaje);
        if (!r.Valido && !r.ServicioNoDisponible) throw new ValidacionException(r.Mensaje, new Dictionary<string, string[]> { ["codigoIpress"] = [r.Mensaje] });

        var e = new Establecimiento
        {
            Tipo = tipo, IdTipoEst = tipo.IdTipoEst, Titular = titular, IdTitular = titular.IdTitular, CodigoIpress = b.CodigoIpress, CodigoIpressValidado = r.Valido,
            NombreEstablecimiento = b.NombreEstablecimiento!.Trim(), Servicios = b.Servicios!.Select(s => s.Trim()).Distinct().ToList(),
            Telefono = b.Telefono, Email = b.Email, HorarioAtencion = b.HorarioAtencion, Sedes = b.Sedes.Select(NuevaSede).ToList(),
        };
        e.NombrarDirector(b.DirectorMedico!.Nombres!.Trim(), b.DirectorMedico.NumeroColegiatura!.Trim(), acceso.Hoy);
        uow.Agregar(e);
        confirmador.Auditar("CREAR", "Establecimiento", () => e.IdEstablecimiento, $"{e.Sedes.Count} sede(s)");
        await confirmador.GuardarAsync();
        return e.ADto();
    }

    public async Task<SedeDto> AgregarSedeAsync(int id, SedeGuardar b)
    {
        var e = await acceso.EstablecimientoPropioAsync(id);
        var v = new Validador();
        ValidarSede(v, b, "");
        v.Lanzar();
        if (e.Sedes.Count >= e.Tipo.Categoria.MaxDirecciones)
            throw new ReglaNegocioException($"La categoría {e.Tipo.Categoria.NombreCategoria} admite como máximo {e.Tipo.Categoria.MaxDirecciones} sede(s).");
        var s = NuevaSede(b);
        e.Sedes.Add(s);
        confirmador.Auditar("CREAR", "Sede", () => s.IdSede);
        await confirmador.GuardarAsync();
        return s.ADto();
    }

    private static void ValidarSede(Validador v, SedeGuardar s, string prefijo) => v
        .Maximo(s.Nombre, 100, prefijo + "nombre")
        .Texto(s.Direccion, 250, prefijo + "direccion", "La dirección de la sede es obligatoria.")
        .Texto(s.Departamento, 50, prefijo + "departamento", "El departamento es obligatorio.")
        .Texto(s.Provincia, 50, prefijo + "provincia", "La provincia es obligatoria.")
        .Texto(s.Distrito, 50, prefijo + "distrito", "El distrito es obligatorio.")
        .Si(!Validador.EsUbigeo(s.Ubigeo), prefijo + "ubigeo", "El ubigeo debe tener 6 dígitos.");

    private Sede NuevaSede(SedeGuardar s) => new()
    {
        Nombre = string.IsNullOrWhiteSpace(s.Nombre) ? "Sede" : s.Nombre.Trim(), Direccion = s.Direccion!.Trim(), Departamento = s.Departamento!.Trim(), Provincia = s.Provincia!.Trim(),
        Distrito = s.Distrito!.Trim(), Ubigeo = s.Ubigeo!, AutoridadCompetente = autoridad.Para(s.Departamento, s.Provincia),
    };

    // ---------- CUS-18 ----------
    public async Task<List<CambioDatosDto>> CambiosAsync(int id)
    {
        await acceso.EstablecimientoAsync(id);
        return (await repo.CambiosAsync(id)).Select(c => c.ADto()).ToList();
    }

    public async Task<CambioDatosDto> RegistrarCambioAsync(int id, CambioDatosCrear b)
    {
        var e = await acceso.EstablecimientoPropioAsync(id);
        new Validador().Si(b.Campo == null, "campo", "Campo no válido.").Texto(b.ValorNuevo, 500, "valorNuevo", "Indique el nuevo valor.")
            .Texto(b.Sustento, 1000, "sustento", "Indique el sustento del cambio.").Lanzar();
        var nuevo = b.ValorNuevo!.Trim();
        var c = new CambioDatos
        {
            IdEstablecimiento = id, Campo = b.Campo!.Value, ValorAnterior = await AplicarAsync(e, b.Campo.Value, nuevo), ValorNuevo = nuevo,
            Sustento = b.Sustento!.Trim(), Fecha = acceso.Ahora, Usuario = acceso.Usuario.Nombre,
        };
        uow.Agregar(c);
        confirmador.Auditar("MODIFICAR", "Establecimiento", () => id, $"Cambio de {b.Campo}");
        await confirmador.GuardarAsync();
        return c.ADto();
    }

    private async Task<string> AplicarAsync(Establecimiento e, CampoCambio campo, string nuevo)
    {
        string anterior;
        switch (campo)
        {
            case CampoCambio.direccion:
                new Validador().Maximo(nuevo, 250, "valorNuevo").Lanzar();
                var sede = e.Sedes.OrderBy(s => s.IdSede).First();
                (anterior, sede.Direccion) = (sede.Direccion, nuevo);
                return anterior;
            case CampoCambio.directorMedico:
                new Validador().Maximo(nuevo, 100, "valorNuevo").Lanzar();
                var colegiatura = e.DirectorActual?.NumeroColegiatura ?? "";
                anterior = $"{e.DirectorActual?.Nombres} (CMP {colegiatura})";
                // El formulario solo pide el nombre; se conserva la colegiatura, como en la API simulada.
                e.NombrarDirector(nuevo, colegiatura, acceso.Hoy);
                return anterior;
            case CampoCambio.servicios:
                var lista = nuevo.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Distinct().ToList();
                new Validador().Si(lista.Count == 0, "valorNuevo", "Indique al menos un servicio.").Lanzar();
                anterior = string.Join(", ", e.Servicios);
                e.Servicios = lista;
                return anterior;
            case CampoCambio.categoria:
                var tipo = (await catalogo.TiposAsync()).FirstOrDefault(t => t.NombreTipo == nuevo || t.IdTipoEst.ToString() == nuevo) ?? throw new ValidacionException("Tipo o categoría no válido.");
                if (e.Sedes.Count > tipo.Categoria.MaxDirecciones)
                    throw new ReglaNegocioException($"La categoría {tipo.Categoria.NombreCategoria} admite como máximo {tipo.Categoria.MaxDirecciones} sede(s).");
                anterior = e.Tipo.NombreTipo;
                (e.Tipo, e.IdTipoEst) = (tipo, tipo.IdTipoEst);
                return anterior;
            default: // titular
                new Validador().Maximo(nuevo, 200, "valorNuevo").Lanzar();
                (anterior, e.Titular.RazonSocial) = (e.Titular.RazonSocial, nuevo);
                return anterior;
        }
    }

    public async Task<List<EventoLineaTiempo>> LineaTiempoAsync(int id)
    {
        await acceso.EstablecimientoAsync(id);
        var ev = new List<EventoLineaTiempo>();
        foreach (var x in await solicitudes.HistorialDeEstablecimientoAsync(id))
            ev.AddRange(x.Historial.Select(h => new EventoLineaTiempo(h.Fecha, $"{x.NumeroExpediente}: {FabricaEstados.Obtener(h.EstadoNuevo).Etiqueta}", h.Motivo, h.Usuario, "estado")));
        ev.AddRange((await repo.CambiosAsync(id)).Select(c => new EventoLineaTiempo(c.Fecha, $"Cambio de {c.Campo}", $"{c.ValorAnterior} → {c.ValorNuevo}", c.Usuario, "cambio")));
        ev.AddRange((await autorizaciones.ListarAsync(idEstablecimiento: id)).Select(a =>
            new EventoLineaTiempo(a.FechaEmision.ToDateTime(new TimeOnly(12, 0), DateTimeKind.Utc), $"Autorización {a.NumeroAutorizacion}", $"Vence el {a.FechaVencimiento:yyyy-MM-dd}", null, "decision")));
        return ev.OrderByDescending(e => e.Fecha).ToList();
    }
}
