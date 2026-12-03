using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using AutorizacionSanitaria.Dominio.Contratos;
using AutorizacionSanitaria.Dominio.Entidades;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
namespace AutorizacionSanitaria.Api.Seguridad;

public sealed class RelojSistema : IReloj
{
    public DateTime Ahora => DateTime.UtcNow;
    /// <summary>Fecha en Lima (UTC-5, sin horario de verano).</summary>
    public DateOnly Hoy => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-5));
}

public sealed class SesionHttp(IHttpContextAccessor http) : ISesion
{
    public Usuario? Usuario { get; set; }
    public string? Ip => http.HttpContext?.Connection.RemoteIpAddress?.ToString();
}

/// <summary>Hash con sal de ASP.NET Core Identity (RNF-01).</summary>
public sealed class HashContrasena : IHashContrasena
{
    private static readonly PasswordHasher<Usuario> Hasher = new();
    public string Crear(string contrasena) => Hasher.HashPassword(null!, contrasena);
    public bool Verificar(string hash, string contrasena) => Hasher.VerifyHashedPassword(null!, hash, contrasena) != PasswordVerificationResult.Failed;
}

public sealed class OpcionesJwt(string clave, int minutos)
{
    public SymmetricSecurityKey Llave { get; } = new(Encoding.UTF8.GetBytes(clave));
    public int Minutos => minutos;
    public const string Emisor = "autorizacion-sanitaria";
}

public sealed class EmisorJwt(OpcionesJwt o) : IEmisorTokens
{
    public (string Token, DateTime ExpiraEn) Emitir(Usuario u)
    {
        var expira = DateTime.UtcNow.AddMinutes(o.Minutos);
        var claims = u.Roles.Select(r => new Claim("role", r.Rol.ToString())).Prepend(new Claim("sub", u.Id.ToString()));
        var t = new JwtSecurityToken(OpcionesJwt.Emisor, OpcionesJwt.Emisor, claims, expires: expira, signingCredentials: new(o.Llave, SecurityAlgorithms.HmacSha256));
        return (new JwtSecurityTokenHandler().WriteToken(t), expira);
    }
}

public static class RegistroSeguridad
{
    public static void AgregarSeguridad(this IServiceCollection s, IConfiguration c)
    {
        var clave = c["JWT_KEY"];
        if (clave is not { Length: >= 32 }) throw new InvalidOperationException("JWT_KEY debe tener al menos 32 caracteres.");
        var jwt = new OpcionesJwt(clave, c.GetValue("JWT_MINUTES", 30));
        s.AddHttpContextAccessor();
        s.AddSingleton(jwt).AddSingleton<IReloj, RelojSistema>().AddSingleton<IHashContrasena, HashContrasena>().AddSingleton<IEmisorTokens, EmisorJwt>();
        s.AddScoped<SesionHttp>().AddScoped<ISesion>(p => p.GetRequiredService<SesionHttp>());
        s.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
        {
            o.MapInboundClaims = false;
            o.TokenValidationParameters = new()
            {
                ValidIssuer = OpcionesJwt.Emisor, ValidAudience = OpcionesJwt.Emisor, IssuerSigningKey = jwt.Llave, ClockSkew = TimeSpan.Zero, RoleClaimType = "role", NameClaimType = "sub",
            };
            // Se consulta el usuario en cada petición: si lo desactivan o cambian sus roles, rige al instante.
            o.Events = new JwtBearerEvents
            {
                OnTokenValidated = async ctx =>
                {
                    var sp = ctx.HttpContext.RequestServices;
                    var u = int.TryParse(ctx.Principal!.FindFirstValue("sub"), out var id) ? await sp.GetRequiredService<IUsuarioRepositorio>().PorIdAsync(id) : null;
                    if (u is not { Activo: true }) { ctx.Fail("Usuario inactivo"); return; }
                    sp.GetRequiredService<SesionHttp>().Usuario = u;
                    ctx.Principal = new ClaimsPrincipal(new ClaimsIdentity(u.Roles.Select(r => new Claim("role", r.Rol.ToString())).Prepend(new Claim("sub", u.Id.ToString())), "jwt", "sub", "role"));
                },
            };
        });
        s.AddAuthorization();
    }
}

public static class Roles
{
    public const string Titular = "Titular", MesaPartes = "MesaPartes", Evaluador = "Evaluador", Inspector = "Inspector", Autoridad = "Autoridad", Administrador = "Administrador";
    public const string Internos = $"{MesaPartes},{Evaluador},{Inspector},{Autoridad},{Administrador}";
    public const string Reportes = $"{Autoridad},{Administrador}";
}
