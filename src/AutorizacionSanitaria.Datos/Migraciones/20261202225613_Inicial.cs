using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AutorizacionSanitaria.Datos.Migraciones
{
    /// <inheritdoc />
    public partial class Inicial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence<int>(
                name: "seq_autorizacion");

            migrationBuilder.CreateSequence<int>(
                name: "seq_catalogo",
                startValue: 2L);

            migrationBuilder.CreateSequence<int>(
                name: "seq_expediente");

            migrationBuilder.CreateTable(
                name: "Bitacora",
                columns: table => new
                {
                    id_bitacora = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    usuario = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    accion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    entidad = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    id_entidad = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    detalle = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ip = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Bitacora", x => x.id_bitacora);
                });

            migrationBuilder.CreateTable(
                name: "Catalogo_especialidad",
                columns: table => new
                {
                    id_especialidad = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    nombre_especialidad = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    nombre_tipo = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Catalogo_especialidad", x => x.id_especialidad);
                });

            migrationBuilder.CreateTable(
                name: "Categoria_establecimiento",
                columns: table => new
                {
                    id_categoria_est = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    nombre_categoria = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    max_direcciones = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Categoria_establecimiento", x => x.id_categoria_est);
                });

            migrationBuilder.CreateTable(
                name: "Persona",
                columns: table => new
                {
                    id_persona = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    tipo_doc = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    numero_doc = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    nombres = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    apellidos = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    fecha_nacimiento = table.Column<DateOnly>(type: "date", nullable: true),
                    telefono = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    correo = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    direccion = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Persona", x => x.id_persona);
                });

            migrationBuilder.CreateTable(
                name: "Tipo_solicitud",
                columns: table => new
                {
                    id_tipo_solicitud = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    nombre = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    codigo = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    plazo_legal = table.Column<short>(type: "smallint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Tipo_solicitud", x => x.id_tipo_solicitud);
                });

            migrationBuilder.CreateTable(
                name: "Usuario",
                columns: table => new
                {
                    id_usuario = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    nombre = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    email = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    password_hash = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    activo = table.Column<bool>(type: "bit", nullable: false),
                    intentos_fallidos = table.Column<int>(type: "int", nullable: false),
                    bloqueado_hasta = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Usuario", x => x.id_usuario);
                });

            migrationBuilder.CreateTable(
                name: "Tipo_establecimiento",
                columns: table => new
                {
                    id_tipo_est = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_categoria_est = table.Column<int>(type: "int", nullable: false),
                    nombre_tipo = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    requiere_internamiento = table.Column<bool>(type: "bit", nullable: false),
                    alcance_atencion = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    perfil_director = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    requiere_emergencia = table.Column<bool>(type: "bit", nullable: false),
                    requiere_seg_radio = table.Column<bool>(type: "bit", nullable: false),
                    requiere_registro_muestras = table.Column<bool>(type: "bit", nullable: false),
                    plazo_vigencia_anios = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Tipo_establecimiento", x => x.id_tipo_est);
                    table.ForeignKey(
                        name: "FK_Tipo_establecimiento_Categoria_establecimiento_id_categoria_est",
                        column: x => x.id_categoria_est,
                        principalTable: "Categoria_establecimiento",
                        principalColumn: "id_categoria_est",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Profesional_salud",
                columns: table => new
                {
                    id_profesional = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_persona = table.Column<int>(type: "int", nullable: true),
                    id_especialidad = table.Column<int>(type: "int", nullable: true),
                    nombres = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    numero_colegiatura = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    fecha_vigencia_habilitacion = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Profesional_salud", x => x.id_profesional);
                    table.ForeignKey(
                        name: "FK_Profesional_salud_Catalogo_especialidad_id_especialidad",
                        column: x => x.id_especialidad,
                        principalTable: "Catalogo_especialidad",
                        principalColumn: "id_especialidad",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Profesional_salud_Persona_id_persona",
                        column: x => x.id_persona,
                        principalTable: "Persona",
                        principalColumn: "id_persona",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Representante_legal",
                columns: table => new
                {
                    id_representante_legal = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_persona = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Representante_legal", x => x.id_representante_legal);
                    table.ForeignKey(
                        name: "FK_Representante_legal_Persona_id_persona",
                        column: x => x.id_persona,
                        principalTable: "Persona",
                        principalColumn: "id_persona",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Usuario_rol",
                columns: table => new
                {
                    id_usuario = table.Column<int>(type: "int", nullable: false),
                    rol = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Usuario_rol", x => new { x.id_usuario, x.rol });
                    table.ForeignKey(
                        name: "FK_Usuario_rol_Usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalTable: "Usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Catalogo_requisito",
                columns: table => new
                {
                    id_requisito = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    nombre_requisito = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    descripcion = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    base_legal = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    obligatorio = table.Column<bool>(type: "bit", nullable: false),
                    formatos = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    tiene_vigencia = table.Column<bool>(type: "bit", nullable: false),
                    id_tipo_est = table.Column<int>(type: "int", nullable: false),
                    id_tipo_solicitud = table.Column<int>(type: "int", nullable: false),
                    version_catalogo = table.Column<int>(type: "int", nullable: false),
                    activo = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Catalogo_requisito", x => x.id_requisito);
                    table.ForeignKey(
                        name: "FK_Catalogo_requisito_Tipo_establecimiento_id_tipo_est",
                        column: x => x.id_tipo_est,
                        principalTable: "Tipo_establecimiento",
                        principalColumn: "id_tipo_est",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Catalogo_requisito_Tipo_solicitud_id_tipo_solicitud",
                        column: x => x.id_tipo_solicitud,
                        principalTable: "Tipo_solicitud",
                        principalColumn: "id_tipo_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Titular",
                columns: table => new
                {
                    id_titular = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_usuario = table.Column<int>(type: "int", nullable: true),
                    tipo_persona = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    tipo_doc = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    numero_doc = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ruc = table.Column<string>(type: "char(11)", maxLength: 200, nullable: false),
                    razon_social = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    domicilio_fiscal = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    telefono = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    correo = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    id_representante_legal = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Titular", x => x.id_titular);
                    table.ForeignKey(
                        name: "FK_Titular_Representante_legal_id_representante_legal",
                        column: x => x.id_representante_legal,
                        principalTable: "Representante_legal",
                        principalColumn: "id_representante_legal",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Titular_Usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalTable: "Usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Establecimiento",
                columns: table => new
                {
                    id_establecimiento = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_tipo_est = table.Column<int>(type: "int", nullable: false),
                    id_titular = table.Column<int>(type: "int", nullable: false),
                    codigo_ipress = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    codigo_ipress_validado = table.Column<bool>(type: "bit", nullable: false),
                    nombre_establecimiento = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    servicios = table.Column<string>(type: "nvarchar(max)", maxLength: -1, nullable: false),
                    telefono = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    email = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    horario_atencion = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    numero_ambientes = table.Column<short>(type: "smallint", nullable: true),
                    area_total_m2 = table.Column<decimal>(type: "decimal(10,2)", precision: 10, scale: 2, nullable: true),
                    estado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    fecha_inicio_actividades = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Establecimiento", x => x.id_establecimiento);
                    table.ForeignKey(
                        name: "FK_Establecimiento_Tipo_establecimiento_id_tipo_est",
                        column: x => x.id_tipo_est,
                        principalTable: "Tipo_establecimiento",
                        principalColumn: "id_tipo_est",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Establecimiento_Titular_id_titular",
                        column: x => x.id_titular,
                        principalTable: "Titular",
                        principalColumn: "id_titular",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Cambio_datos",
                columns: table => new
                {
                    id_cambio = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    campo = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    valor_anterior = table.Column<string>(type: "nvarchar(max)", maxLength: -1, nullable: false),
                    valor_nuevo = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    sustento = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    usuario = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Cambio_datos", x => x.id_cambio);
                    table.ForeignKey(
                        name: "FK_Cambio_datos_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DirectorxEstablecimiento",
                columns: table => new
                {
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    id_profesional = table.Column<int>(type: "int", nullable: false),
                    fecha_inicio = table.Column<DateOnly>(type: "date", nullable: false),
                    fecha_fin = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DirectorxEstablecimiento", x => new { x.id_establecimiento, x.id_profesional });
                    table.ForeignKey(
                        name: "FK_DirectorxEstablecimiento_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_DirectorxEstablecimiento_Profesional_salud_id_profesional",
                        column: x => x.id_profesional,
                        principalTable: "Profesional_salud",
                        principalColumn: "id_profesional",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Sede",
                columns: table => new
                {
                    id_sede = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    nombre = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    direccion = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    departamento = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    provincia = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    distrito = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    ubigeo = table.Column<string>(type: "char(6)", maxLength: 200, nullable: false),
                    autoridad_competente = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Sede", x => x.id_sede);
                    table.ForeignKey(
                        name: "FK_Sede_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Autorizacion",
                columns: table => new
                {
                    id_autorizacion = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    numero_autorizacion = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    id_sede = table.Column<int>(type: "int", nullable: false),
                    numero_resolucion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    fecha_emision = table.Column<DateOnly>(type: "date", nullable: false),
                    fecha_vencimiento = table.Column<DateOnly>(type: "date", nullable: false),
                    servicios_autorizados = table.Column<string>(type: "nvarchar(max)", maxLength: -1, nullable: false),
                    sin_efecto = table.Column<bool>(type: "bit", nullable: false),
                    ultimo_umbral_alertado = table.Column<int>(type: "int", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Autorizacion", x => x.id_autorizacion);
                    table.ForeignKey(
                        name: "FK_Autorizacion_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Autorizacion_Sede_id_sede",
                        column: x => x.id_sede,
                        principalTable: "Sede",
                        principalColumn: "id_sede",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Solicitud",
                columns: table => new
                {
                    id_solicitud = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    numero_expediente = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    id_sede = table.Column<int>(type: "int", nullable: false),
                    id_tipo_solicitud = table.Column<int>(type: "int", nullable: false),
                    id_autorizacion_anterior = table.Column<int>(type: "int", nullable: true),
                    id_usuario_solicitante = table.Column<int>(type: "int", nullable: false),
                    fecha_presentacion = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    fecha_vencimiento_plazo = table.Column<DateOnly>(type: "date", nullable: false),
                    estado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    id_evaluador = table.Column<int>(type: "int", nullable: true),
                    version_catalogo = table.Column<int>(type: "int", nullable: false),
                    version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    fecha_modificacion = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Solicitud", x => x.id_solicitud);
                    table.ForeignKey(
                        name: "FK_Solicitud_Autorizacion_id_autorizacion_anterior",
                        column: x => x.id_autorizacion_anterior,
                        principalTable: "Autorizacion",
                        principalColumn: "id_autorizacion",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Solicitud_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Solicitud_Sede_id_sede",
                        column: x => x.id_sede,
                        principalTable: "Sede",
                        principalColumn: "id_sede",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Solicitud_Tipo_solicitud_id_tipo_solicitud",
                        column: x => x.id_tipo_solicitud,
                        principalTable: "Tipo_solicitud",
                        principalColumn: "id_tipo_solicitud",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Solicitud_Usuario_id_evaluador",
                        column: x => x.id_evaluador,
                        principalTable: "Usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Solicitud_Usuario_id_usuario_solicitante",
                        column: x => x.id_usuario_solicitante,
                        principalTable: "Usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Cambio_estado",
                columns: table => new
                {
                    id_cambio_estado = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    estado_anterior = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    estado_nuevo = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    usuario = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    motivo = table.Column<string>(type: "nvarchar(600)", maxLength: 600, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Cambio_estado", x => x.id_cambio_estado);
                    table.ForeignKey(
                        name: "FK_Cambio_estado_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Decision",
                columns: table => new
                {
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    resultado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    fundamento = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    numero_resolucion = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    autoridad = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Decision", x => x.id_solicitud);
                    table.ForeignKey(
                        name: "FK_Decision_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Informe_tecnico",
                columns: table => new
                {
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    conclusion = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    resumen = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    recomendaciones = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    evaluador = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Informe_tecnico", x => x.id_solicitud);
                    table.ForeignKey(
                        name: "FK_Informe_tecnico_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Observacion",
                columns: table => new
                {
                    id_observacion = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    origen = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    id_acta = table.Column<string>(type: "char(24)", maxLength: 200, nullable: true),
                    descripcion = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    severidad = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    plazo_dias = table.Column<int>(type: "int", nullable: false),
                    fecha_registro = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    fecha_limite = table.Column<DateOnly>(type: "date", nullable: false),
                    estado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    subsanacion_comentario = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    subsanacion_fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    verificacion_resultado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    verificacion_comentario = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    verificacion_fecha = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    verificacion_usuario = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Observacion", x => x.id_observacion);
                    table.ForeignKey(
                        name: "FK_Observacion_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Programacion_inspeccion",
                columns: table => new
                {
                    id_inspeccion = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    id_establecimiento = table.Column<int>(type: "int", nullable: false),
                    tipo_inspeccion = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    fecha_programada = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    fecha_notificacion = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    estado = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    motivo = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    conclusion = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    id_acta = table.Column<string>(type: "char(24)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Programacion_inspeccion", x => x.id_inspeccion);
                    table.ForeignKey(
                        name: "FK_Programacion_inspeccion_Establecimiento_id_establecimiento",
                        column: x => x.id_establecimiento,
                        principalTable: "Establecimiento",
                        principalColumn: "id_establecimiento",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Programacion_inspeccion_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SolicitudxRequisito",
                columns: table => new
                {
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    id_requisito = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SolicitudxRequisito", x => new { x.id_solicitud, x.id_requisito });
                    table.ForeignKey(
                        name: "FK_SolicitudxRequisito_Catalogo_requisito_id_requisito",
                        column: x => x.id_requisito,
                        principalTable: "Catalogo_requisito",
                        principalColumn: "id_requisito",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SolicitudxRequisito_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Documento",
                columns: table => new
                {
                    id_documento = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    id_solicitud = table.Column<int>(type: "int", nullable: false),
                    id_requisito = table.Column<int>(type: "int", nullable: true),
                    nombre_requisito = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    id_observacion = table.Column<int>(type: "int", nullable: true),
                    id_inspeccion = table.Column<int>(type: "int", nullable: true),
                    origen = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    nombre_archivo = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    clave_archivo = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    tipo_documento = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    emisor = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    fecha_emision = table.Column<DateOnly>(type: "date", nullable: true),
                    fecha_vencimiento = table.Column<DateOnly>(type: "date", nullable: true),
                    version = table.Column<int>(type: "int", nullable: false),
                    tamano_bytes = table.Column<long>(type: "bigint", nullable: false),
                    fecha_carga = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    conforme = table.Column<bool>(type: "bit", nullable: true),
                    comentario_evaluacion = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    vigente = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Documento", x => x.id_documento);
                    table.ForeignKey(
                        name: "FK_Documento_Catalogo_requisito_id_requisito",
                        column: x => x.id_requisito,
                        principalTable: "Catalogo_requisito",
                        principalColumn: "id_requisito",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Documento_Observacion_id_observacion",
                        column: x => x.id_observacion,
                        principalTable: "Observacion",
                        principalColumn: "id_observacion",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Documento_Programacion_inspeccion_id_inspeccion",
                        column: x => x.id_inspeccion,
                        principalTable: "Programacion_inspeccion",
                        principalColumn: "id_inspeccion",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Documento_Solicitud_id_solicitud",
                        column: x => x.id_solicitud,
                        principalTable: "Solicitud",
                        principalColumn: "id_solicitud",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "InspeccionxInspector",
                columns: table => new
                {
                    id_inspeccion = table.Column<int>(type: "int", nullable: false),
                    id_usuario = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InspeccionxInspector", x => new { x.id_inspeccion, x.id_usuario });
                    table.ForeignKey(
                        name: "FK_InspeccionxInspector_Programacion_inspeccion_id_inspeccion",
                        column: x => x.id_inspeccion,
                        principalTable: "Programacion_inspeccion",
                        principalColumn: "id_inspeccion",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InspeccionxInspector_Usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalTable: "Usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Autorizacion_fecha_vencimiento",
                table: "Autorizacion",
                column: "fecha_vencimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Autorizacion_id_establecimiento",
                table: "Autorizacion",
                column: "id_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Autorizacion_id_sede",
                table: "Autorizacion",
                column: "id_sede");

            migrationBuilder.CreateIndex(
                name: "IX_Autorizacion_numero_autorizacion",
                table: "Autorizacion",
                column: "numero_autorizacion",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Bitacora_fecha",
                table: "Bitacora",
                column: "fecha");

            migrationBuilder.CreateIndex(
                name: "IX_Cambio_datos_id_establecimiento",
                table: "Cambio_datos",
                column: "id_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Cambio_estado_id_solicitud",
                table: "Cambio_estado",
                column: "id_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_Catalogo_requisito_id_tipo_est_id_tipo_solicitud_activo",
                table: "Catalogo_requisito",
                columns: new[] { "id_tipo_est", "id_tipo_solicitud", "activo" });

            migrationBuilder.CreateIndex(
                name: "IX_Catalogo_requisito_id_tipo_solicitud",
                table: "Catalogo_requisito",
                column: "id_tipo_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_DirectorxEstablecimiento_id_profesional",
                table: "DirectorxEstablecimiento",
                column: "id_profesional");

            migrationBuilder.CreateIndex(
                name: "IX_Documento_fecha_vencimiento",
                table: "Documento",
                column: "fecha_vencimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Documento_id_inspeccion",
                table: "Documento",
                column: "id_inspeccion");

            migrationBuilder.CreateIndex(
                name: "IX_Documento_id_observacion",
                table: "Documento",
                column: "id_observacion");

            migrationBuilder.CreateIndex(
                name: "IX_Documento_id_requisito",
                table: "Documento",
                column: "id_requisito");

            migrationBuilder.CreateIndex(
                name: "IX_Documento_id_solicitud",
                table: "Documento",
                column: "id_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_Establecimiento_codigo_ipress",
                table: "Establecimiento",
                column: "codigo_ipress",
                unique: true,
                filter: "[codigo_ipress] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Establecimiento_id_tipo_est",
                table: "Establecimiento",
                column: "id_tipo_est");

            migrationBuilder.CreateIndex(
                name: "IX_Establecimiento_id_titular",
                table: "Establecimiento",
                column: "id_titular");

            migrationBuilder.CreateIndex(
                name: "IX_Establecimiento_nombre_establecimiento",
                table: "Establecimiento",
                column: "nombre_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_InspeccionxInspector_id_usuario",
                table: "InspeccionxInspector",
                column: "id_usuario");

            migrationBuilder.CreateIndex(
                name: "IX_Observacion_id_solicitud",
                table: "Observacion",
                column: "id_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_Profesional_salud_id_especialidad",
                table: "Profesional_salud",
                column: "id_especialidad");

            migrationBuilder.CreateIndex(
                name: "IX_Profesional_salud_id_persona",
                table: "Profesional_salud",
                column: "id_persona");

            migrationBuilder.CreateIndex(
                name: "IX_Programacion_inspeccion_id_establecimiento",
                table: "Programacion_inspeccion",
                column: "id_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Programacion_inspeccion_id_solicitud",
                table: "Programacion_inspeccion",
                column: "id_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_Representante_legal_id_persona",
                table: "Representante_legal",
                column: "id_persona");

            migrationBuilder.CreateIndex(
                name: "IX_Sede_distrito",
                table: "Sede",
                column: "distrito");

            migrationBuilder.CreateIndex(
                name: "IX_Sede_id_establecimiento",
                table: "Sede",
                column: "id_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_estado",
                table: "Solicitud",
                column: "estado");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_id_autorizacion_anterior",
                table: "Solicitud",
                column: "id_autorizacion_anterior");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_id_establecimiento",
                table: "Solicitud",
                column: "id_establecimiento");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_id_evaluador",
                table: "Solicitud",
                column: "id_evaluador");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_id_tipo_solicitud",
                table: "Solicitud",
                column: "id_tipo_solicitud");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_id_usuario_solicitante",
                table: "Solicitud",
                column: "id_usuario_solicitante");

            migrationBuilder.CreateIndex(
                name: "IX_Solicitud_numero_expediente",
                table: "Solicitud",
                column: "numero_expediente",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_solicitud_en_tramite",
                table: "Solicitud",
                column: "id_sede",
                unique: true,
                filter: "[estado] <> 'Aprobado' AND [estado] <> 'Denegado'");

            migrationBuilder.CreateIndex(
                name: "IX_SolicitudxRequisito_id_requisito",
                table: "SolicitudxRequisito",
                column: "id_requisito");

            migrationBuilder.CreateIndex(
                name: "IX_Tipo_establecimiento_id_categoria_est",
                table: "Tipo_establecimiento",
                column: "id_categoria_est");

            migrationBuilder.CreateIndex(
                name: "IX_Tipo_establecimiento_nombre_tipo",
                table: "Tipo_establecimiento",
                column: "nombre_tipo",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Tipo_solicitud_codigo",
                table: "Tipo_solicitud",
                column: "codigo",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Titular_id_representante_legal",
                table: "Titular",
                column: "id_representante_legal");

            migrationBuilder.CreateIndex(
                name: "IX_Titular_id_usuario",
                table: "Titular",
                column: "id_usuario",
                unique: true,
                filter: "[id_usuario] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Titular_ruc",
                table: "Titular",
                column: "ruc",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Usuario_email",
                table: "Usuario",
                column: "email",
                unique: true);
        
            // RNF-07: la bitácora solo admite inserciones.
            migrationBuilder.Sql("CREATE TRIGGER tr_bitacora_inalterable ON Bitacora INSTEAD OF UPDATE, DELETE AS BEGIN THROW 51000, 'La bitacora no se puede modificar ni eliminar.', 1; END");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Bitacora");

            migrationBuilder.DropTable(
                name: "Cambio_datos");

            migrationBuilder.DropTable(
                name: "Cambio_estado");

            migrationBuilder.DropTable(
                name: "Decision");

            migrationBuilder.DropTable(
                name: "DirectorxEstablecimiento");

            migrationBuilder.DropTable(
                name: "Documento");

            migrationBuilder.DropTable(
                name: "Informe_tecnico");

            migrationBuilder.DropTable(
                name: "InspeccionxInspector");

            migrationBuilder.DropTable(
                name: "SolicitudxRequisito");

            migrationBuilder.DropTable(
                name: "Usuario_rol");

            migrationBuilder.DropTable(
                name: "Profesional_salud");

            migrationBuilder.DropTable(
                name: "Observacion");

            migrationBuilder.DropTable(
                name: "Programacion_inspeccion");

            migrationBuilder.DropTable(
                name: "Catalogo_requisito");

            migrationBuilder.DropTable(
                name: "Catalogo_especialidad");

            migrationBuilder.DropTable(
                name: "Solicitud");

            migrationBuilder.DropTable(
                name: "Autorizacion");

            migrationBuilder.DropTable(
                name: "Tipo_solicitud");

            migrationBuilder.DropTable(
                name: "Sede");

            migrationBuilder.DropTable(
                name: "Establecimiento");

            migrationBuilder.DropTable(
                name: "Tipo_establecimiento");

            migrationBuilder.DropTable(
                name: "Titular");

            migrationBuilder.DropTable(
                name: "Categoria_establecimiento");

            migrationBuilder.DropTable(
                name: "Representante_legal");

            migrationBuilder.DropTable(
                name: "Usuario");

            migrationBuilder.DropTable(
                name: "Persona");

            migrationBuilder.DropSequence(
                name: "seq_autorizacion");

            migrationBuilder.DropSequence(
                name: "seq_catalogo");

            migrationBuilder.DropSequence(
                name: "seq_expediente");
        }
    }
}
