import { useState, type FormEvent } from 'react';
import { bitacoraApi, catalogosApi, usuariosApi } from '../../api/services';
import type { FiltroBitacora, Requisito, RequisitoGuardar, Rol, Usuario } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Alerta, Badge, Campo, Card, Cargando, Encabezado, ErrorApi, Modal, Vacio } from '../../components/ui';
import { fechaHora } from '../../domain/formato';
import { ETIQUETA_ROL, ROLES } from '../../domain/roles';
import { limpiarErrores, requerido, validarEmail, validarPassword } from '../../domain/validacion';
import { useAccion, useAsync } from '../../hooks/useAsync';

// ---------------------------------------------------------------------------
// CUS-02 Gestionar usuarios y roles (RF-39, RNF-02, RNF-04)
// ---------------------------------------------------------------------------
function ModalUsuario({ usuario, onCerrar, onHecho }: { usuario: Usuario | null; onCerrar: () => void; onHecho: (m: string) => void }) {
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [password, setPassword] = useState('');
  const [roles, setRoles] = useState<Rol[]>(usuario?.roles ?? []);
  const [activo, setActivo] = useState(usuario?.activo ?? true);
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const { enviando, error, ejecutar } = useAccion();

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = limpiarErrores({
      nombre: requerido(nombre, 'El nombre'),
      email: usuario ? null : validarEmail(email),
      password: usuario ? null : validarPassword(password),
      roles: roles.length ? null : 'Seleccione al menos un rol.',
    });
    setErrores(errs);
    if (Object.keys(errs).length) return;
    const r = await ejecutar(() =>
      usuario ? usuariosApi.actualizar(usuario.id, { nombre, roles, activo }) : usuariosApi.crear({ nombre, email, password, roles }),
    );
    if (r) onHecho(usuario ? 'Usuario actualizado.' : 'Usuario creado.');
  };

  return (
    <Modal titulo={usuario ? 'Editar usuario' : 'Nuevo usuario'} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <Campo etiqueta="Nombre" requerido error={errores.nombre}>{(id, a) => <input id={id} {...a} value={nombre} onChange={(e) => setNombre(e.target.value)} />}</Campo>
        <Campo etiqueta="Correo" requerido error={errores.email}>{(id, a) => <input id={id} {...a} type="email" value={email} disabled={!!usuario} onChange={(e) => setEmail(e.target.value)} />}</Campo>
        {!usuario && (
          <Campo etiqueta="Contraseña inicial" requerido error={errores.password} ayuda="Mín. 8 caracteres con mayúscula, minúscula, número y símbolo.">
            {(id, a) => <input id={id} {...a} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Campo>
        )}
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="req" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Roles</legend>
          {errores.roles && <span className="error" style={{ color: 'var(--c-error)', fontSize: '0.8rem' }}>{errores.roles}</span>}
          <div className="check-lista">
            {ROLES.map((r) => (
              <label key={r}>
                <input type="checkbox" checked={roles.includes(r)} onChange={(e) => setRoles((p) => (e.target.checked ? [...p, r] : p.filter((x) => x !== r)))} />
                {ETIQUETA_ROL[r]}
              </label>
            ))}
          </div>
        </fieldset>
        {usuario && (
          <label style={{ display: 'flex', gap: 8 }}>
            <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} /> Usuario activo
          </label>
        )}
        <div className="acciones derecha">
          <button type="button" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn-primario" disabled={enviando}>Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

export function UsuariosPage() {
  const { data, loading, error, recargar } = useAsync(() => usuariosApi.listar(), []);
  const [editando, setEditando] = useState<Usuario | null | 'nuevo'>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const desbloqueo = useAccion();
  const hecho = (m: string) => {
    setEditando(null);
    setAviso(m);
    void recargar();
  };
  return (
    <>
      <Encabezado titulo="Usuarios y roles" cus="CUS-02">
        <button type="button" className="btn-primario" onClick={() => setEditando('nuevo')}>+ Nuevo usuario</button>
      </Encabezado>
      {aviso && <Alerta tipo="ok">{aviso}</Alerta>}
      <ErrorApi error={error || desbloqueo.error} />
      <Card>
        {loading ? <Cargando /> : (
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Nombre</th><th>Correo</th><th>Roles</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {(data ?? []).map((u) => {
                  const bloqueado = !!u.bloqueadoHasta && Date.parse(u.bloqueadoHasta) > Date.now();
                  return (
                    <tr key={u.id}>
                      <td>{u.nombre}</td>
                      <td>{u.email}</td>
                      <td>{u.roles.map((r) => ETIQUETA_ROL[r]).join(', ')}</td>
                      <td>
                        {!u.activo ? <Badge>Inactivo</Badge> : bloqueado ? <Badge tono="error">Bloqueado</Badge> : <Badge tono="ok">Activo</Badge>}
                      </td>
                      <td>
                        <div className="acciones">
                          <button type="button" className="btn-sm" onClick={() => setEditando(u)}>Editar</button>
                          {bloqueado && (
                            <button type="button" className="btn-sm" onClick={async () => {
                              const ok = await desbloqueo.ejecutar(async () => {
                                await usuariosApi.desbloquear(u.id);
                                return true;
                              });
                              if (ok) hecho('Cuenta desbloqueada.');
                            }}>
                              Desbloquear
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editando && <ModalUsuario usuario={editando === 'nuevo' ? null : editando} onCerrar={() => setEditando(null)} onHecho={hecho} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// CUS-05 Gestionar catálogo de requisitos (RF-13 a RF-15)
// ---------------------------------------------------------------------------
const FORMATOS = ['pdf', 'jpg', 'png', 'dwg'];

function ModalRequisito({ req, idTipoEst, idTipoSolicitud, onCerrar, onHecho }: { req: Requisito | null; idTipoEst: number; idTipoSolicitud: number; onCerrar: () => void; onHecho: (m: string) => void }) {
  const [r, setR] = useState<RequisitoGuardar>(
    req
      ? { nombreRequisito: req.nombreRequisito, descripcion: req.descripcion, baseLegal: req.baseLegal, obligatorio: req.obligatorio, formatos: req.formatos, tieneVigencia: req.tieneVigencia, idTipoEst: req.idTipoEst, idTipoSolicitud: req.idTipoSolicitud }
      : { nombreRequisito: '', descripcion: '', baseLegal: '', obligatorio: true, formatos: ['pdf'], tieneVigencia: false, idTipoEst, idTipoSolicitud },
  );
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const res = await ejecutar(() => (req ? catalogosApi.actualizarRequisito(req.idRequisito, r) : catalogosApi.crearRequisito(r)));
    if (res) onHecho(`Requisito guardado. Nueva versión del catálogo: v${res.versionCatalogo}. Las solicitudes ya presentadas conservan su versión.`);
  };
  return (
    <Modal titulo={req ? 'Editar requisito' : 'Nuevo requisito'} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <Campo etiqueta="Nombre" requerido>{(id) => <input id={id} maxLength={150} value={r.nombreRequisito} onChange={(e) => setR({ ...r, nombreRequisito: e.target.value })} />}</Campo>
        <Campo etiqueta="Descripción">{(id) => <textarea id={id} maxLength={1000} value={r.descripcion ?? ''} onChange={(e) => setR({ ...r, descripcion: e.target.value })} />}</Campo>
        <Campo etiqueta="Base legal">{(id) => <input id={id} maxLength={100} value={r.baseLegal ?? ''} onChange={(e) => setR({ ...r, baseLegal: e.target.value })} />}</Campo>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="req" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Formatos aceptados</legend>
          <div className="acciones">
            {FORMATOS.map((f) => (
              <label key={f} style={{ display: 'flex', gap: 4 }}>
                <input type="checkbox" checked={r.formatos.includes(f)} onChange={(e) => setR({ ...r, formatos: e.target.checked ? [...r.formatos, f] : r.formatos.filter((x) => x !== f) })} />
                .{f}
              </label>
            ))}
          </div>
        </fieldset>
        <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={r.obligatorio} onChange={(e) => setR({ ...r, obligatorio: e.target.checked })} /> Obligatorio</label>
        <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={r.tieneVigencia} onChange={(e) => setR({ ...r, tieneVigencia: e.target.checked })} /> El documento tiene fecha de vencimiento</label>
        <div className="acciones derecha">
          <button type="button" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn-primario" disabled={enviando || !r.nombreRequisito.trim() || !r.formatos.length}>Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

export function CatalogoPage() {
  const cat = useAsync(() => Promise.all([catalogosApi.tiposEstablecimiento(), catalogosApi.tiposSolicitud(), catalogosApi.categorias()]), []);
  const [idTipoEst, setIdTipoEst] = useState(1);
  const [idTipoSol, setIdTipoSol] = useState(1);
  const reqs = useAsync(() => catalogosApi.requisitos(idTipoEst, idTipoSol), [idTipoEst, idTipoSol]);
  const [editando, setEditando] = useState<Requisito | null | 'nuevo'>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const accion = useAccion();
  const [vigencia, setVigencia] = useState<Record<number, number>>({});

  const hecho = (m: string) => {
    setEditando(null);
    setAviso(m);
    void reqs.recargar();
    void cat.recargar();
  };

  if (cat.loading) return <Cargando />;
  if (!cat.data) return <ErrorApi error={cat.error} />;
  const [tipos, tiposSol, categorias] = cat.data;

  return (
    <>
      <Encabezado titulo="Catálogo de requisitos" cus="CUS-05" descripcion="Requisitos por tipo de establecimiento y procedimiento. Cada cambio crea una nueva versión del catálogo (RF-15)." />
      {aviso && <Alerta tipo="ok">{aviso}</Alerta>}
      <ErrorApi error={accion.error} />

      <Card titulo="Tipos de establecimiento y vigencia de la autorización" acciones={<span className="cus">RF-13</span>}>
        <div className="tabla-wrap">
          <table>
            <thead><tr><th>Tipo</th><th>Categoría</th><th>Máx. sedes</th><th>Internamiento</th><th>Vigencia (años)</th><th /></tr></thead>
            <tbody>
              {tipos.map((t) => (
                <tr key={t.idTipoEst}>
                  <td>{t.nombreTipo}</td>
                  <td>{categorias.find((c) => c.idCategoriaEst === t.idCategoriaEst)?.nombreCategoria}</td>
                  <td>{categorias.find((c) => c.idCategoriaEst === t.idCategoriaEst)?.maxDirecciones}</td>
                  <td>{t.requiereInternamiento ? 'Sí' : 'No'}</td>
                  <td style={{ width: 120 }}>
                    <input aria-label={`Vigencia de ${t.nombreTipo}`} type="number" min={1} max={10} value={vigencia[t.idTipoEst] ?? t.plazoVigenciaAnios} onChange={(e) => setVigencia((p) => ({ ...p, [t.idTipoEst]: Number(e.target.value) }))} />
                  </td>
                  <td>
                    {vigencia[t.idTipoEst] !== undefined && vigencia[t.idTipoEst] !== t.plazoVigenciaAnios && (
                      <button type="button" className="btn-sm" onClick={async () => (await accion.ejecutar(() => catalogosApi.actualizarTipo(t.idTipoEst, { plazoVigenciaAnios: vigencia[t.idTipoEst] }))) && hecho('Vigencia actualizada.')}>
                        Guardar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card titulo="Requisitos" acciones={<button type="button" className="btn-primario btn-sm" onClick={() => setEditando('nuevo')}>+ Nuevo requisito</button>}>
        <div className="filtros">
          <Campo etiqueta="Tipo de establecimiento" className="angosto">
            {(id) => <select id={id} value={idTipoEst} onChange={(e) => setIdTipoEst(Number(e.target.value))}>{tipos.map((t) => <option key={t.idTipoEst} value={t.idTipoEst}>{t.nombreTipo}</option>)}</select>}
          </Campo>
          <Campo etiqueta="Procedimiento" className="angosto">
            {(id) => <select id={id} value={idTipoSol} onChange={(e) => setIdTipoSol(Number(e.target.value))}>{tiposSol.map((t) => <option key={t.idTipoSolicitud} value={t.idTipoSolicitud}>{t.nombre}</option>)}</select>}
          </Campo>
        </div>
        <ErrorApi error={reqs.error} />
        {reqs.loading ? <Cargando /> : !reqs.data?.length ? <Vacio>Sin requisitos para esta combinación.</Vacio> : (
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Requisito</th><th>Obligatorio</th><th>Formatos</th><th>Vigencia</th><th>Versión</th><th /></tr></thead>
              <tbody>
                {reqs.data.map((r) => (
                  <tr key={r.idRequisito}>
                    <td>{r.nombreRequisito}<br /><span className="muted">{r.baseLegal}</span></td>
                    <td>{r.obligatorio ? 'Sí' : 'No'}</td>
                    <td>{r.formatos.map((f) => '.' + f).join(', ')}</td>
                    <td>{r.tieneVigencia ? 'Sí' : 'No'}</td>
                    <td>v{r.versionCatalogo}</td>
                    <td>
                      <div className="acciones">
                        <button type="button" className="btn-sm" onClick={() => setEditando(r)}>Editar</button>
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={async () => {
                            if (!window.confirm(`¿Desactivar "${r.nombreRequisito}"? Las solicitudes ya presentadas no se afectan.`)) return;
                            const ok = await accion.ejecutar(async () => {
                              await catalogosApi.eliminarRequisito(r.idRequisito);
                              return true;
                            });
                            if (ok) hecho('Requisito desactivado. Se creó una nueva versión del catálogo.');
                          }}
                        >
                          Desactivar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editando && <ModalRequisito req={editando === 'nuevo' ? null : editando} idTipoEst={idTipoEst} idTipoSolicitud={idTipoSol} onCerrar={() => setEditando(null)} onHecho={hecho} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// CUS-22 Consultar bitácora de auditoría (RF-41, RNF-07: solo lectura)
// ---------------------------------------------------------------------------
export function BitacoraPage() {
  const { usuario } = useAuth();
  const [filtro, setFiltro] = useState<FiltroBitacora>({ usuario: '', accion: '', desde: '', hasta: '' });
  const [aplicado, setAplicado] = useState<FiltroBitacora>({ pagina: 1, tamanoPagina: 20 });
  const { data, loading, error } = useAsync(() => bitacoraApi.buscar(aplicado), [JSON.stringify(aplicado), usuario?.id]);
  const paginas = data ? Math.max(1, Math.ceil(data.total / data.tamanoPagina)) : 1;

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    setAplicado({ ...filtro, pagina: 1, tamanoPagina: 20 });
  };

  return (
    <>
      <Encabezado titulo="Bitácora de auditoría" cus="CUS-22" descripcion="Registro inalterable de operaciones: solo consulta." />
      <Card>
        <form className="filtros" onSubmit={buscar}>
          <Campo etiqueta="Usuario">{(id) => <input id={id} value={filtro.usuario} onChange={(e) => setFiltro({ ...filtro, usuario: e.target.value })} />}</Campo>
          <Campo etiqueta="Acción" className="angosto">
            {(id) => (
              <select id={id} value={filtro.accion} onChange={(e) => setFiltro({ ...filtro, accion: e.target.value })}>
                <option value="">Todas</option>
                {['LOGIN', 'LOGIN_FALLIDO', 'BLOQUEAR_CUENTA', 'CREAR', 'MODIFICAR', 'CAMBIAR_ESTADO', 'DESCARGAR', 'NOTIFICAR', 'SUBSANAR', 'VERIFICAR_SUBSANACION', 'VALIDAR_RENIPRESS'].map((a) => <option key={a}>{a}</option>)}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Desde" className="angosto">{(id) => <input id={id} type="date" value={filtro.desde} onChange={(e) => setFiltro({ ...filtro, desde: e.target.value })} />}</Campo>
          <Campo etiqueta="Hasta" className="angosto">{(id) => <input id={id} type="date" value={filtro.hasta} onChange={(e) => setFiltro({ ...filtro, hasta: e.target.value })} />}</Campo>
          <button type="submit" className="btn-primario">Filtrar</button>
        </form>
        <ErrorApi error={error} />
        {loading ? <Cargando /> : !data?.items.length ? <Vacio>Sin registros.</Vacio> : (
          <>
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Detalle</th></tr></thead>
                <tbody>
                  {data.items.map((b) => (
                    <tr key={b.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fechaHora(b.fecha)}</td>
                      <td>{b.usuario}</td>
                      <td><code>{b.accion}</code></td>
                      <td>{b.entidad} <span className="muted">{b.idEntidad}</span></td>
                      <td>{b.detalle ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="acciones" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <span className="muted">{data.total} registro(s) · página {data.pagina} de {paginas}</span>
              <div className="acciones">
                <button type="button" className="btn-sm" disabled={data.pagina <= 1} onClick={() => setAplicado({ ...aplicado, pagina: data.pagina - 1 })}>Anterior</button>
                <button type="button" className="btn-sm" disabled={data.pagina >= paginas} onClick={() => setAplicado({ ...aplicado, pagina: data.pagina + 1 })}>Siguiente</button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
