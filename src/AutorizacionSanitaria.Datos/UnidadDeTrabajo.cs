using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
namespace AutorizacionSanitaria.Datos;

public sealed class UnidadDeTrabajo(ContextoDatos db) : IUnidadDeTrabajo
{
    public void Agregar(object entidad) => db.Add(entidad);

    public async Task GuardarAsync(Func<IEnumerable<RegistroBitacora>> bitacora)
    {
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync();
            await db.SaveChangesAsync();
            db.Bitacora.AddRange(bitacora());
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ReglaNegocioException("Otra persona modificó estos datos al mismo tiempo. Recargue la página e intente de nuevo.");
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw new ReglaNegocioException("Ya existe un registro con esos datos.");
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2628 or 8152 })
        {
            throw new ValidacionException("Un texto supera la longitud permitida.");
        }
    }

#pragma warning disable EF1002 // el nombre sale de un enum, no del usuario
    public async Task<int> SiguienteAsync(Secuencia secuencia) =>
        (await db.Database.SqlQueryRaw<int>($"SELECT NEXT VALUE FOR {ContextoDatos.NombreSecuencia(secuencia)} AS Value").ToListAsync())[0];
}
