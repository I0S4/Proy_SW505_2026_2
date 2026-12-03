using AutorizacionSanitaria.Dominio;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using AutorizacionSanitaria.Negocio.Comun;
using AutorizacionSanitaria.Negocio.Contratos;
namespace AutorizacionSanitaria.Negocio.Servicios;

public sealed record OpcionesSeguridad(int MaxIntentos = 5, int MinutosBloqueo = 15);

/// <summary>CUS-01 y CUS-02. El Integrante 3 puede reemplazar IHashContrasena e IEmisorTokens por Identity.</summary>
public sealed class UsuarioServicio(IUsuarioRepositorio usuarios, IUnidadDeTrabajo uow, Confirmador confirmador, Acceso acceso, IReloj reloj,
    IHashContrasena hash, IEmisorTokens tokens, OpcionesSeguridad opciones)
{
    public async Task<LoginResponse> LoginAsync(LoginRequest r)
    {
        new Validador().Si(string.IsNullOrWhiteSpace(r.Email), "email", "Ingrese su correo.").Si(string.IsNullOrEmpty(r.Password), "password", "Ingrese su contraseña.").Lanzar();
        var u = await usuarios.PorEmailAsync(r.Email!.Trim());
        if (u == null) throw Credenciales();
        if (u.BloqueadoHasta > reloj.Ahora)
            throw new CuentaBloqueadaException($"La cuenta está bloqueada hasta las {u.BloqueadoHasta.Value.AddHours(-5):HH:mm} por intentos fallidos.");

        confirmador.UsuarioExplicito = u.Email;
        if (!u.Activo || !hash.Verificar(u.PasswordHash, r.Password!))
        {
            u.IntentosFallidos++;
            confirmador.Auditar("LOGIN_FALLIDO", "Usuario", () => u.Id, $"Intento {u.IntentosFallidos}");
            var bloquear = u.IntentosFallidos >= opciones.MaxIntentos;
            if (bloquear)
            {
                (u.BloqueadoHasta, u.IntentosFallidos) = (reloj.Ahora.AddMinutes(opciones.MinutosBloqueo), 0);
                confirmador.Auditar("BLOQUEAR_CUENTA", "Usuario", () => u.Id, $"Bloqueo temporal por {opciones.MaxIntentos} intentos fallidos");
            }
            await confirmador.GuardarAsync();
            throw bloquear
                ? new CuentaBloqueadaException($"La cuenta se bloqueó temporalmente por {opciones.MaxIntentos} intentos fallidos. Intente en {opciones.MinutosBloqueo} minutos.")
                : Credenciales();
        }
        (u.IntentosFallidos, u.BloqueadoHasta) = (0, null);
        confirmador.Auditar("LOGIN", "Usuario", () => u.Id);
        await confirmador.GuardarAsync();
        var (token, expira) = tokens.Emitir(u);
        return new LoginResponse(token, expira, u.ADto());
    }
    private static NoAutenticadoException Credenciales() => new("Correo o contraseña incorrectos.");

    public async Task LogoutAsync()
    {
        var id = acceso.Usuario.Id;
        confirmador.Auditar("LOGOUT", "Usuario", () => id);
        await confirmador.GuardarAsync();
    }

    public UsuarioDto Actual() => acceso.Usuario.ADto();

    public async Task<List<UsuarioDto>> ListarAsync(Rol? rol) => (await usuarios.ListarAsync(rol)).Select(u => u.ADto()).ToList();

    public async Task<UsuarioDto> CrearAsync(UsuarioCrear b)
    {
        new Validador().Texto(b.Nombre, 150, "nombre", "El nombre es obligatorio.")
            .Si(!Validador.EsCorreo(b.Email), "email", "Correo no válido.").Maximo(b.Email, 100, "email")
            .Si(!Validador.EsContrasenaSegura(b.Password), "password", "La contraseña debe tener al menos 8 caracteres, con mayúscula, minúscula, número y símbolo.")
            .Si(b.Roles is not { Count: > 0 }, "roles", "Seleccione al menos un rol.").Lanzar();
        if (await usuarios.PorEmailAsync(b.Email!.Trim()) != null) throw new ReglaNegocioException("Ya existe un usuario con ese correo.");
        var u = new Usuario { Nombre = b.Nombre!.Trim(), Email = b.Email.Trim(), PasswordHash = hash.Crear(b.Password!) };
        u.AsignarRoles(b.Roles!);
        uow.Agregar(u);
        confirmador.Auditar("CREAR", "Usuario", () => u.Id, $"Roles: {string.Join(", ", b.Roles!)}");
        await confirmador.GuardarAsync();
        return u.ADto();
    }

    public async Task<UsuarioDto> ActualizarAsync(int id, UsuarioActualizar b)
    {
        var u = await usuarios.PorIdAsync(id) ?? throw new NoEncontradoException();
        new Validador().Texto(b.Nombre, 150, "nombre", "El nombre es obligatorio.").Si(b.Roles is not { Count: > 0 }, "roles", "Seleccione al menos un rol.").Lanzar();
        if (u.Id == acceso.Usuario.Id && (!b.Activo || !b.Roles!.Contains(Rol.Administrador)))
            throw new ReglaNegocioException("No puede desactivarse ni quitarse el rol de administrador a sí mismo.");
        (u.Nombre, u.Activo) = (b.Nombre!.Trim(), b.Activo);
        u.AsignarRoles(b.Roles!);
        confirmador.Auditar("MODIFICAR", "Usuario", () => u.Id, $"Roles: {string.Join(", ", b.Roles!)}; activo: {b.Activo}");
        await confirmador.GuardarAsync();
        return u.ADto();
    }

    public async Task DesbloquearAsync(int id)
    {
        var u = await usuarios.PorIdAsync(id) ?? throw new NoEncontradoException();
        (u.BloqueadoHasta, u.IntentosFallidos) = (null, 0);
        confirmador.Auditar("DESBLOQUEAR", "Usuario", () => u.Id);
        await confirmador.GuardarAsync();
    }
}
