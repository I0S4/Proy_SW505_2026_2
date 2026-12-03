// API RENIPRESS simulada (RNF-17). Imita la consulta de un código IPRESS en el registro de SUSALUD.
// Reglas, iguales a las del adaptador en memoria y a la API simulada del frontend:
//   - El código debe tener 8 dígitos (si no: 400).
//   - Termina en 0  → no existe en RENIPRESS (404).
//   - 99999999      → el servicio "se cae" (503), para probar los reintentos de RNF-18.
//   - Cualquier otro → existe y está ACTIVO.
// Los códigos de la semilla tienen nombre propio para que la demostración sea coherente.

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var conocidos = new Dictionary<string, string>
{
    ["00012345"] = "POLICLINICO SAN GABRIEL",
    ["00023456"] = "CLINICA MISTI",
};

app.MapGet("/api/ipress/{codigo}", (string codigo) =>
{
    if (codigo.Length != 8 || !codigo.All(char.IsAsciiDigit))
        return Results.Problem("El código IPRESS debe tener 8 dígitos.", statusCode: 400);
    if (codigo == "99999999") return Results.Problem("Servicio RENIPRESS no disponible (simulado).", statusCode: 503);
    if (codigo.EndsWith('0')) return Results.Problem("El código no figura en RENIPRESS.", statusCode: 404);
    return Results.Ok(new { codigo, nombre = conocidos.GetValueOrDefault(codigo, $"IPRESS {codigo}"), estado = "ACTIVO" });
});

app.MapGet("/health", () => Results.Text("Healthy"));
app.Run();
