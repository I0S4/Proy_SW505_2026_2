using AutorizacionSanitaria.Dominio.Contratos;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Minio;
using Minio.DataModel.Args;
using Minio.Exceptions;
namespace AutorizacionSanitaria.Documentos;

public sealed record OpcionesMinio(string Endpoint, string AccessKey, string SecretKey, string Bucket, bool Ssl)
{
    public static OpcionesMinio? Desde(IConfiguration c) =>
        c["Minio:Endpoint"] is { Length: > 0 } endpoint
            ? new OpcionesMinio(endpoint, c["Minio:AccessKey"] ?? "", c["Minio:SecretKey"] ?? "", c["Minio:Bucket"] is { Length: > 0 } b ? b : "documentos", c.GetValue("Minio:Ssl", false))
            : null;
}

/// <summary>
/// Gestión documental en MinIO, compatible con S3 (RNF-29). Los objetos se guardan con nombre único
/// y el bucket es privado: solo se descargan con un enlace firmado de la API (RF-18, RNF-14).
/// </summary>
public sealed class AlmacenMinio : IAlmacenArchivos
{
    private readonly IMinioClient _cliente;
    private readonly OpcionesMinio _o;
    private readonly EnlacesFirmados _enlaces;
    private readonly ILogger<AlmacenMinio> _log;
    private volatile bool _bucketListo;

    public AlmacenMinio(OpcionesMinio o, EnlacesFirmados enlaces, ILogger<AlmacenMinio> log)
    {
        (_o, _enlaces, _log) = (o, enlaces, log);
        _cliente = new MinioClient().WithEndpoint(o.Endpoint).WithCredentials(o.AccessKey, o.SecretKey).WithSSL(o.Ssl).Build();
    }

    private async Task AsegurarBucketAsync(CancellationToken ct = default)
    {
        if (_bucketListo) return;
        if (!await _cliente.BucketExistsAsync(new BucketExistsArgs().WithBucket(_o.Bucket), ct))
        {
            await _cliente.MakeBucketAsync(new MakeBucketArgs().WithBucket(_o.Bucket), ct);
            _log.LogInformation("Bucket {Bucket} creado en MinIO", _o.Bucket);
        }
        _bucketListo = true;
    }

    public async Task<string> GuardarAsync(Stream contenido, string extension)
    {
        await AsegurarBucketAsync();
        var clave = $"{Guid.NewGuid():N}.{extension}";
        // Se copia a memoria para conocer el tamaño exacto (los archivos están limitados a 10 MB, RNF-12).
        using var copia = new MemoryStream();
        await contenido.CopyToAsync(copia);
        copia.Position = 0;
        await _cliente.PutObjectAsync(new PutObjectArgs().WithBucket(_o.Bucket).WithObject(clave)
            .WithStreamData(copia).WithObjectSize(copia.Length).WithContentType("application/octet-stream"));
        return clave;
    }

    public (string Url, DateTime ExpiraEn) CrearEnlace(string clave, string nombreArchivo) => _enlaces.Crear(clave, nombreArchivo);

    public async Task<Stream?> AbrirAsync(string clave)
    {
        var destino = new MemoryStream();
        try
        {
            await _cliente.GetObjectAsync(new GetObjectArgs().WithBucket(_o.Bucket).WithObject(clave)
                .WithCallbackStream(async (s, ct) => await s.CopyToAsync(destino, ct)));
        }
        catch (Exception e) when (e is ObjectNotFoundException or BucketNotFoundException)
        {
            await destino.DisposeAsync();
            return null;
        }
        destino.Position = 0;
        return destino;
    }

    public async Task<bool> DisponibleAsync(CancellationToken ct = default)
    {
        try
        {
            await AsegurarBucketAsync(ct);
            return true;
        }
        catch (Exception e)
        {
            _log.LogWarning(e, "MinIO no responde");
            return false;
        }
    }
}
