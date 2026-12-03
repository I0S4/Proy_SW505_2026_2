namespace AutorizacionSanitaria.Negocio.Tests;

/// <summary>Registro público de cuentas (RF-39, RNF-04).</summary>
public class RegistroCuentaTests
{
    private readonly Escenario s = new();

    public RegistroCuentaTests()
    {
        s.Hash.Setup(h => h.Crear(It.IsAny<string>())).Returns("hash-nuevo");
        s.Tokens.Setup(t => t.Emitir(It.IsAny<Usuario>())).Returns(("token-nuevo", Escenario.Ahora.AddMinutes(30)));
        s.Sesion.SetupGet(x => x.Usuario).Returns((Usuario?)null); // nadie ha iniciado sesión
    }

    [Fact]
    public async Task CreaCuentaDeTitularYEntraDirectamente()
    {
        var r = await s.UsuarioServicio.RegistrarCuentaAsync(new("María López", " maria@correo.pe ", "Clave123!"));

        Assert.Equal("token-nuevo", r.Token);
        Assert.Equal("maria@correo.pe", r.Usuario.Email);
        Assert.Equal(Rol.Titular, Assert.Single(r.Usuario.Roles));
        var u = Assert.IsType<Usuario>(Assert.Single(s.Agregados));
        Assert.Equal("hash-nuevo", u.PasswordHash); // RNF-01: nunca la contraseña en texto plano
        var b = Assert.Single(s.Bitacora);
        Assert.Equal(("REGISTRO", "maria@correo.pe"), (b.Accion, b.Usuario));
    }

    [Fact]
    public async Task CorreoDuplicadoSeRechaza()
    {
        s.Usuarios.Setup(r => r.PorEmailAsync("ya@existe.pe")).ReturnsAsync(Escenario.Usuario(40, Rol.Titular));
        var e = await Assert.ThrowsAsync<ReglaNegocioException>(() => s.UsuarioServicio.RegistrarCuentaAsync(new("Ana", "ya@existe.pe", "Clave123!")));
        Assert.Equal(409, e.Codigo);
        Assert.Empty(s.Agregados);
    }

    [Theory]
    [InlineData("", "a@b.pe", "Clave123!", "nombre")]
    [InlineData("Ana", "sin-arroba", "Clave123!", "email")]
    [InlineData("Ana", "a@b.pe", "corta", "password")]
    [InlineData("Ana", "a@b.pe", "sinmayuscula1!", "password")]
    public async Task DatosInvalidosSeRechazanPorCampo(string nombre, string email, string password, string campo)
    {
        var e = await Assert.ThrowsAsync<ValidacionException>(() => s.UsuarioServicio.RegistrarCuentaAsync(new(nombre, email, password)));
        Assert.Contains(campo, e.Errores.Keys);
        Assert.Empty(s.Agregados);
    }
}
