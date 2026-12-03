using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Patrones;
using AutorizacionSanitaria.Negocio.Servicios;
using Microsoft.Extensions.DependencyInjection;
namespace AutorizacionSanitaria.Negocio;

public static class RegistroNegocio
{
    public static IServiceCollection AgregarNegocio(this IServiceCollection s, OpcionesArchivos archivos, OpcionesSeguridad seguridad) => s
        .AddSingleton(archivos).AddSingleton(seguridad).AddSingleton<AsignadorAutoridad>()
        .AddScoped<Acceso>().AddScoped<Confirmador>().AddScoped<GestorArchivos>()
        .AddScoped<IProcedimiento, ProcedimientoInicial>().AddScoped<IProcedimiento, ProcedimientoRenovacion>().AddScoped<IProcedimiento, ProcedimientoModificacion>()
        .AddScoped<FabricaProcedimientos>()
        .AddScoped<UsuarioServicio>().AddScoped<CatalogoServicio>().AddScoped<TitularServicio>().AddScoped<EstablecimientoServicio>()
        .AddScoped<SolicitudServicio>().AddScoped<ExpedienteServicio>().AddScoped<InspeccionServicio>().AddScoped<ObservacionServicio>()
        .AddScoped<DocumentoServicio>().AddScoped<AutorizacionServicio>().AddScoped<AlertaVencimientoServicio>().AddScoped<ConsultaServicio>();
}
