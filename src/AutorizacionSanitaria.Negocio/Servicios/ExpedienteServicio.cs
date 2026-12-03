using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Dominio.Estados;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
using AutorizacionSanitaria.Negocio.Patrones;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M2 y M7 · CUS-07 a CUS-09, CUS-15, CUS-16, CUS-19, CUS-20.</summary>
public sealed class ExpedienteServicio(ISolicitudRepositorio solicitudes, IUsuarioRepositorio usuarios, IAutorizacionRepositorio autorizaciones, IActaRepositorio actas,
    FabricaProcedimientos procedimientos, GestorArchivos archivos, IUnidadDeTrabajo uow, Confirmador confirmador, Acceso acceso)
{
    public async Task<List<ExpedienteResumen>> BandejaAsync(EstadoExpediente? estado, string? q, bool soloVencidos)
    {
        var lista = (await solicitudes.ListarAsync(EspecificacionBandeja.Para(acceso.Usuario))).Select(x => x.AResumen(acceso.Hoy));
        if (estado != null) lista = lista.Where(r => r.Estado == estado);
        if (!string.IsNullOrWhiteSpace(q))
            lista = lista.Where(r => r.NumeroExpediente.Contains(q.Trim(), StringComparison.OrdinalIgnoreCase) || r.Establecimiento.Contains(q.Trim(), StringComparison.OrdinalIgnoreCase));
        if (soloVencidos) lista = lista.Where(r => r.DiasRestantes <= 5); // vencidos o por vencer, como espera la pantalla
        return lista.OrderBy(r => r.DiasRestantes ?? int.MaxValue).ToList();
    }

    public async Task<ExpedienteDetalle> ObtenerAsync(int id) => await DetalleAsync(await acceso.ExpedienteAsync(id));

    private async Task<ExpedienteDetalle> GuardarAsync(Solicitud x)
    {
        await confirmador.GuardarAsync(x);
        return await DetalleAsync(x);
    }

    public async Task<ExpedienteDetalle> RecibirAsync(int id)
    {
        var x = await acceso.ExpedienteAsync(id);
        x.Recibir(acceso.Accion);
        return await GuardarAsync(x);
    }

    public async Task<ExpedienteDetalle> AdmisibilidadAsync(int id, AdmisibilidadRequest b)
    {
        var x = await acceso.ExpedienteAsync(id);
        new Validador().Si(b.Resultado == null, "resultado", "Indique el resultado.").Maximo(b.Motivo, 500, "motivo")
            .Si(b.Resultado == ResultadoAdmisibilidad.Observado && b.Observaciones is not { Count: > 0 }, "observaciones", "Indique qué requisitos están incompletos.").Lanzar();
        if (b.Resultado == ResultadoAdmisibilidad.Observado) x.ObservarAdmisibilidad(acceso.Accion, Motivo(b.Motivo, "Requisitos incompletos"), Validador.Observaciones(b.Observaciones));
        else x.Admitir(acceso.Accion, Motivo(b.Motivo, "Requisitos completos"));
        return await GuardarAsync(x);
    }
    private static string Motivo(string? m, string porDefecto) => string.IsNullOrWhiteSpace(m) ? porDefecto : m.Trim();

    public async Task<ExpedienteDetalle> AsignarAsync(int id, AsignarRequest b)
    {
        var x = await acceso.ExpedienteAsync(id);
        var ev = await usuarios.PorIdAsync(b.IdEvaluador);
        if (ev is not { Activo: true } || !ev.Tiene(Rol.Evaluador)) throw new ValidacionException("Seleccione un evaluador válido.");
        x.Asignar(acceso.Accion, ev);
        return await GuardarAsync(x);
    }

    public async Task<ExpedienteDetalle> EvaluarDocumentosAsync(int id, EvaluacionDocumentalRequest b)
    {
        var x = await acceso.ExpedienteAsync(id);
        acceso.ExigirEvaluadorAsignado(x);
        x.Comprobar(Operacion.EvaluarDocumentos);
        var docs = (b.Documentos ?? []).Select(d => new EvaluacionDocumento(
            x.Documentos.FirstOrDefault(y => y.IdDocumento == d.IdDocumento && y.Vigente && y.IdRequisito != null) ?? throw new ValidacionException("Un documento no pertenece al expediente."),
            d.Conforme, d.Comentario)).ToList();
        foreach (var d in docs) new Validador().Maximo(d.Comentario, 500, "comentario").Lanzar();
        var obs = Validador.Observaciones(b.Observaciones);
        if (docs.Any(d => !d.Conforme) && obs.Count == 0) throw new ValidacionException("Registre al menos una observación para los documentos no conformes.");
        x.EvaluarDocumentos(acceso.Accion, docs, obs);
        return await GuardarAsync(x);
    }

    public async Task<ExpedienteDetalle> InformeAsync(int id, InformeTecnicoRequest b)
    {
        var x = await acceso.ExpedienteAsync(id);
        acceso.ExigirEvaluadorAsignado(x);
        x.Comprobar(Operacion.EmitirInforme);
        new Validador().Si(b.Conclusion == null, "conclusion", "Indique la conclusión.")
            .Si((b.Resumen ?? "").Trim().Length < 20, "resumen", "El resumen debe tener al menos 20 caracteres.")
            .Maximo(b.Resumen, 4000, "resumen").Maximo(b.Recomendaciones, 2000, "recomendaciones").Lanzar();
        x.EmitirInforme(acceso.Accion, new InformeTecnico { Conclusion = b.Conclusion!.Value, Resumen = b.Resumen!.Trim(), Recomendaciones = b.Recomendaciones, Fecha = acceso.Ahora, Evaluador = acceso.Usuario.Nombre });
        return await GuardarAsync(x);
    }

    /// <summary>CUS-16 · RF-29 a RF-32.</summary>
    public async Task<ExpedienteDetalle> DecidirAsync(int id, DecisionRequest b, IReadOnlyList<ArchivoSubido> subidos)
    {
        var x = await acceso.ExpedienteAsync(id);
        x.Comprobar(Operacion.Decidir);
        var aprueba = b.Resultado == ResultadoDecision.Aprobado;
        new Validador().Si(b.Resultado == null, "resultado", "Indique la decisión.")
            .Texto(b.Fundamento, 4000, "fundamento", "El fundamento es obligatorio.")
            .Texto(b.NumeroResolucion, 50, "numeroResolucion", "El número de resolución es obligatorio.")
            .Si(subidos.Count == 0, "resolucion", "Adjunte la resolución firmada.").Lanzar();
        if (aprueba)
        {
            x.ComprobarAprobable();
            new Validador().Si(b.ServiciosAutorizados is not { Count: > 0 }, "serviciosAutorizados", "Indique los servicios autorizados.").Lanzar();
        }
        await archivos.ValidarAsync(subidos[0], ["pdf"]);

        var a = acceso.Accion;
        x.Documentos.Add(await archivos.GuardarAsync(subidos[0], new Documento { Origen = OrigenDocumento.Resolucion, TipoDocumento = "Resolución", Emisor = a.Actor.Nombre, FechaEmision = a.Hoy }, a.Ahora));
        var d = new Decision { Resultado = b.Resultado!.Value, Fundamento = b.Fundamento!.Trim(), NumeroResolucion = b.NumeroResolucion!.Trim(), Fecha = a.Ahora, Autoridad = a.Actor.Nombre };
        x.Decidir(a, d);
        var est = x.Establecimiento;
        if (aprueba)
        {
            await procedimientos.Obtener(x.TipoSolicitud.Codigo).AlAprobarAsync(x);
            var aut = new Autorizacion
            {
                NumeroAutorizacion = $"AS-{a.Hoy.Year}-{await uow.SiguienteAsync(Secuencia.Autorizacion):D6}", IdEstablecimiento = est.IdEstablecimiento, IdSede = x.IdSede,
                NumeroResolucion = d.NumeroResolucion, FechaEmision = a.Hoy, FechaVencimiento = a.Hoy.AddYears(est.Tipo.PlazoVigenciaAnios), ServiciosAutorizados = b.ServiciosAutorizados!,
            };
            uow.Agregar(aut);
            confirmador.Auditar("CREAR", "Autorizacion", () => aut.NumeroAutorizacion, $"Vence el {aut.FechaVencimiento:yyyy-MM-dd}");
            est.Estado = EstadoEstablecimiento.Autorizado;
        }
        else if ((await autorizaciones.ListarAsync(idEstablecimiento: est.IdEstablecimiento)).All(y => y.SinEfecto))
            est.Estado = EstadoEstablecimiento.NoAutorizado;
        return await GuardarAsync(x);
    }

    public async Task<List<EventoLineaTiempo>> LineaTiempoAsync(int id)
    {
        var x = await acceso.ExpedienteAsync(id);
        var ev = x.Historial.Select(h => new EventoLineaTiempo(h.Fecha, $"Estado: {FabricaEstados.Obtener(h.EstadoNuevo).Etiqueta}", h.Motivo, h.Usuario,
            FabricaEstados.Obtener(h.EstadoNuevo).EsFinal ? "decision" : "estado")).ToList();
        ev.AddRange(x.Documentos.Select(d => new EventoLineaTiempo(d.FechaCarga, $"Documento cargado: {d.NombreArchivo}", d.Version > 1 ? $"Versión {d.Version}" : d.NombreRequisito, null, "documento")));
        foreach (var o in x.Observaciones)
        {
            ev.Add(new(o.FechaRegistro, $"Observación {o.Codigo} ({o.Origen})", o.Descripcion, null, "observacion"));
            if (o.SubsanacionFecha is { } f) ev.Add(new(f, $"Subsanación de {o.Codigo}", o.SubsanacionComentario, null, "observacion"));
            if (o.VerificacionFecha is { } v) ev.Add(new(v, $"{o.Codigo}: {(o.VerificacionResultado == ResultadoVerificacion.Levantada ? "levantada" : "no levantada")}", o.VerificacionComentario, o.VerificacionUsuario, "observacion"));
        }
        ev.AddRange(x.Inspecciones.Select(i => new EventoLineaTiempo(i.FechaProgramada, $"Inspección {i.TipoInspeccion.ToString().ToLowerInvariant()} ({i.Estado})", i.Motivo ?? i.Conclusion?.ToString(), null, "inspeccion")));
        return ev.OrderByDescending(e => e.Fecha).ToList();
    }

    private async Task<ExpedienteDetalle> DetalleAsync(Solicitud x)
    {
        var listas = x.Inspecciones.Count == 0 ? [] : await actas.PorIdsAsync(x.Inspecciones.Select(i => i.IdActa).ToList());
        var resolucion = x.Documentos.LastOrDefault(d => d.Origen == OrigenDocumento.Resolucion);
        return new ExpedienteDetalle(x.AResumen(acceso.Hoy))
        {
            IdEstablecimiento = x.IdEstablecimiento, IdSede = x.IdSede, IdTipoSolicitud = x.IdTipoSolicitud, CodigoTipoSolicitud = x.TipoSolicitud.Codigo,
            IdAutorizacionAnterior = x.IdAutorizacionAnterior, NombreTipoEstablecimiento = x.Establecimiento.Tipo.NombreTipo, Titular = x.Establecimiento.Titular.RazonSocial,
            VersionCatalogo = x.VersionCatalogo, IdEvaluador = x.IdEvaluador,
            Documentos = x.Documentos.Where(d => d.Vigente && d.IdRequisito != null).OrderBy(d => d.IdRequisito).Select(d => d.ADto()).ToList(),
            Requisitos = x.Requisitos.Select(r => r.Requisito.ADto()).OrderBy(r => r.IdRequisito).ToList(),
            Observaciones = x.Observaciones.OrderBy(o => o.Id).Select(o => o.ADto()).ToList(),
            Inspecciones = x.Inspecciones.OrderBy(i => i.IdInspeccion).Select(i => i.ADto(x, listas.GetValueOrDefault(i.IdActa))).ToList(),
            InformeTecnico = x.InformeTecnico is { } t ? new(t.Conclusion, t.Resumen, t.Recomendaciones, t.Fecha, t.Evaluador) : null,
            Decision = x.Decision is { } d ? new(d.Resultado, d.Fundamento, d.NumeroResolucion, d.Fecha, d.Autoridad, resolucion?.ADto()) : null,
            Historial = x.Historial.OrderBy(h => h.IdCambioEstado).Select(h => new CambioEstadoDto(h.EstadoAnterior, h.EstadoNuevo, h.Fecha, h.Usuario, h.Motivo)).ToList(),
        };
    }
}
