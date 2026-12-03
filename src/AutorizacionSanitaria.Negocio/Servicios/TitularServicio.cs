using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

/// <summary>M1 · CUS-03 · RF-01. La bitácora nunca lleva DNI ni nombres (RNF-11).</summary>
public sealed class TitularServicio(IEstablecimientoRepositorio repo, IUnidadDeTrabajo uow, Confirmador confirmador, Acceso acceso)
{
    public async Task<TitularDto> MioAsync() => (await ActualAsync()).ADto();
    private async Task<Titular> ActualAsync() => await acceso.TitularAsync() ?? throw new NoEncontradoException("Aún no ha registrado sus datos de titular.");

    public async Task<TitularDto> RegistrarAsync(TitularGuardar b)
    {
        Validar(b);
        if (await acceso.TitularAsync() != null) throw new ReglaNegocioException("Ya registró sus datos de titular.");
        var t = new Titular { IdUsuario = acceso.Usuario.Id };
        await GuardarAsync(t, b, "CREAR", esNuevo: true);
        return t.ADto();
    }

    public async Task<TitularDto> ActualizarAsync(TitularGuardar b)
    {
        Validar(b);
        var t = await ActualAsync();
        await GuardarAsync(t, b, "MODIFICAR", esNuevo: false);
        return t.ADto();
    }

    private async Task GuardarAsync(Titular t, TitularGuardar b, string accion, bool esNuevo)
    {
        if (await repo.ExisteRucAsync(b.Ruc!, esNuevo ? null : t.IdTitular)) throw new ReglaNegocioException("Ya existe un titular con ese RUC.");
        (t.TipoPersona, t.TipoDoc, t.NumeroDoc, t.Ruc) = (b.TipoPersona!.Value, b.TipoDoc!.Value, b.NumeroDoc!, b.Ruc!);
        (t.RazonSocial, t.DomicilioFiscal, t.Telefono, t.Correo) = (b.RazonSocial!.Trim(), b.DomicilioFiscal!.Trim(), b.Telefono, b.Correo!.Trim());
        if (b.TipoPersona == TipoPersona.NATURAL) t.RepresentanteLegal = null;
        else
        {
            var r = b.RepresentanteLegal!;
            t.RepresentanteLegal ??= new RepresentanteLegal { Persona = new Persona() };
            var p = t.RepresentanteLegal.Persona;
            (p.TipoDoc, p.NumeroDoc, p.Nombres, p.Apellidos) = (r.TipoDoc!.Value, r.NumeroDoc!, r.Nombres!.Trim(), r.Apellidos!.Trim());
        }
        if (esNuevo) uow.Agregar(t);
        confirmador.Auditar(accion, "Titular", () => t.IdTitular);
        await confirmador.GuardarAsync();
    }

    private static void Validar(TitularGuardar b)
    {
        var r = b.RepresentanteLegal;
        var juridica = b.TipoPersona == TipoPersona.JURIDICA;
        var v = new Validador()
            .Si(b.TipoPersona == null, "tipoPersona", "Indique el tipo de persona.")
            .Si(!Validador.EsDocumento(b.TipoDoc, b.NumeroDoc), "numeroDoc", "El número de documento no es válido.")
            .Si(!Validador.EsRuc(b.Ruc), "ruc", "El RUC no es válido.")
            .Texto(b.RazonSocial, 200, "razonSocial", "La razón social es obligatoria.")
            .Texto(b.DomicilioFiscal, 250, "domicilioFiscal", "El domicilio fiscal es obligatorio.")
            .Si(!Validador.EsCorreo(b.Correo), "correo", "Correo no válido.").Maximo(b.Correo, 100, "correo").Maximo(b.Telefono, 20, "telefono")
            .Si(juridica && string.IsNullOrWhiteSpace(r?.NumeroDoc), "representanteLegal", "La persona jurídica debe indicar su representante legal.");
        if (juridica && !string.IsNullOrWhiteSpace(r?.NumeroDoc))
            v.Si(!Validador.EsDocumento(r.TipoDoc, r.NumeroDoc), "representanteLegal.numeroDoc", "El documento del representante no es válido.")
             .Texto(r.Nombres, 100, "representanteLegal.nombres", "Los nombres del representante son obligatorios.")
             .Texto(r.Apellidos, 100, "representanteLegal.apellidos", "Los apellidos del representante son obligatorios.");
        v.Lanzar();
    }
}
