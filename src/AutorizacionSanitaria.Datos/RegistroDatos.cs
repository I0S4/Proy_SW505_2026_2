using AutorizacionSanitaria.Datos.Mongo;
using AutorizacionSanitaria.Datos.Repositorios;
using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using MongoDB.Driver;
namespace AutorizacionSanitaria.Datos;

public static class RegistroDatos
{
    public static IServiceCollection AgregarDatos(this IServiceCollection s, IConfiguration c)
    {
        s.AddDbContext<ContextoDatos>(o => o.UseSqlServer(c.GetConnectionString("Sql")));
        s.AddSingleton<IMongoClient>(_ =>
        {
            var ajustes = MongoClientSettings.FromConnectionString(c.GetConnectionString("Mongo"));
            ajustes.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            return new MongoClient(ajustes);
        });
        s.AddSingleton(p => p.GetRequiredService<IMongoClient>().GetDatabase(c["Mongo:Base"] ?? "autorizacion_sanitaria"));
        return s.AddScoped<IUnidadDeTrabajo, UnidadDeTrabajo>().AddScoped<Semilla>().AddScoped<IUsuarioRepositorio, UsuarioRepositorio>().AddScoped<ICatalogoRepositorio, CatalogoRepositorio>()
            .AddScoped<IEstablecimientoRepositorio, EstablecimientoRepositorio>().AddScoped<ISolicitudRepositorio, SolicitudRepositorio>()
            .AddScoped<IAutorizacionRepositorio, AutorizacionRepositorio>().AddScoped<IBitacoraRepositorio, BitacoraRepositorio>().AddSingleton<IActaRepositorio, ActaRepositorio>();
    }
}
