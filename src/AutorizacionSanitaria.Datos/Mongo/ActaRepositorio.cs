using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using MongoDB.Bson;
using MongoDB.Bson.Serialization;
using MongoDB.Bson.Serialization.Conventions;
using MongoDB.Bson.Serialization.Serializers;
using MongoDB.Driver;
namespace AutorizacionSanitaria.Datos.Mongo;

/// <summary>Colección "actas": lista de verificación, respuestas y hallazgos (RNF-28).</summary>
public sealed class ActaRepositorio(IMongoDatabase mongo) : IActaRepositorio
{
    private readonly IMongoCollection<ActaInspeccion> _actas = mongo.GetCollection<ActaInspeccion>("actas");

    static ActaRepositorio()
    {
        ConventionRegistry.Register("actas", new ConventionPack { new CamelCaseElementNameConvention(), new EnumRepresentationConvention(BsonType.String), new IgnoreExtraElementsConvention(true) },
            t => t.Namespace == typeof(ActaInspeccion).Namespace);
        BsonClassMap.RegisterClassMap<ActaInspeccion>(m => { m.AutoMap(); m.MapIdMember(a => a.Id).SetSerializer(new StringSerializer(BsonType.ObjectId)); });
    }

    public Task CrearAsync(ActaInspeccion acta)
    {
        acta.Id = ObjectId.GenerateNewId().ToString();
        return Ejecutar(() => _actas.InsertOneAsync(acta));
    }
    public Task ReemplazarAsync(ActaInspeccion acta) => Ejecutar(() => _actas.ReplaceOneAsync(a => a.Id == acta.Id, acta));
    public async Task<Dictionary<string, ActaInspeccion>> PorIdsAsync(IReadOnlyCollection<string> ids)
    {
        if (ids.Count == 0) return [];
        var lista = new List<ActaInspeccion>();
        await Ejecutar(async () => lista = await _actas.Find(Builders<ActaInspeccion>.Filter.In(a => a.Id, ids)).ToListAsync());
        return lista.ToDictionary(a => a.Id);
    }

    private static async Task Ejecutar(Func<Task> accion)
    {
        try { await accion(); }
        catch (Exception e) when (e is MongoException or TimeoutException)
        {
            throw new ServicioNoDisponibleException("El servicio de inspecciones no está disponible. Intente más tarde.");
        }
    }
}
