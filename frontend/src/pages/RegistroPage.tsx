import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Logo } from '../components/Layout';
import { Campo, ErrorApi } from '../components/ui';
import { useAccion } from '../hooks/useAsync';
import { limpiarErrores, requerido, validarEmail, validarPassword, type Errores } from '../domain/validacion';

type CampoRegistro = 'nombre' | 'email' | 'password' | 'confirmacion';

export function validarRegistro(d: Record<CampoRegistro, string>): Errores<CampoRegistro> {
  return limpiarErrores<CampoRegistro>({
    nombre: requerido(d.nombre, 'El nombre'),
    email: validarEmail(d.email.trim()),
    password: validarPassword(d.password),
    confirmacion: d.password !== d.confirmacion ? 'Las contraseñas no coinciden.' : null,
  });
}

/**
 * Crear cuenta (RF-39): cualquier persona se registra y entra como Titular para iniciar sus trámites.
 * Los roles internos (mesa de partes, evaluador, etc.) solo los crea el administrador (CUS-02).
 */
export function RegistroPage() {
  const { usuario, registrar } = useAuth();
  const [d, setD] = useState<Record<CampoRegistro, string>>({ nombre: '', email: '', password: '', confirmacion: '' });
  const [errores, setErrores] = useState<Errores<CampoRegistro>>({});
  const [acepta, setAcepta] = useState(false);
  const { enviando, error, ejecutar } = useAccion();
  const recienCreada = useRef(false);

  // Con sesión iniciada no se muestra el formulario. Si la cuenta se acaba de crear, el siguiente
  // paso natural es registrar los datos del titular (CUS-03); si ya tenía sesión, va al inicio.
  if (usuario) {
    return recienCreada.current ? <Navigate to="/titular" replace state={{ cuentaNueva: true }} /> : <Navigate to="/inicio" replace />;
  }

  const set = (k: CampoRegistro, v: string) => setD((p) => ({ ...p, [k]: v }));

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validarRegistro(d);
    setErrores(errs);
    if (Object.keys(errs).length || !acepta) return;
    recienCreada.current = true;
    const u = await ejecutar(() => registrar({ nombre: d.nombre.trim(), email: d.email.trim(), password: d.password }));
    if (!u) recienCreada.current = false;
  };

  return (
    <div className="login">
      <div className="card">
        <div className="logo" style={{ color: 'var(--c-primario)' }}>
          <Logo size={36} />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Crear cuenta</h1>
            <span className="muted">Para titulares de establecimientos de salud</span>
          </div>
        </div>
        <ErrorApi error={error} />
        <form onSubmit={enviar} className="grid" noValidate>
          <Campo etiqueta="Nombre o razón social" requerido error={errores.nombre}>
            {(id, a) => <input id={id} {...a} autoComplete="name" maxLength={150} value={d.nombre} onChange={(e) => set('nombre', e.target.value)} />}
          </Campo>
          <Campo etiqueta="Correo electrónico" requerido error={errores.email} ayuda="Aquí recibirá las notificaciones de sus trámites.">
            {(id, a) => <input id={id} {...a} type="email" autoComplete="email" maxLength={100} value={d.email} onChange={(e) => set('email', e.target.value)} />}
          </Campo>
          <Campo etiqueta="Contraseña" requerido error={errores.password} ayuda="Mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo.">
            {(id, a) => <input id={id} {...a} type="password" autoComplete="new-password" value={d.password} onChange={(e) => set('password', e.target.value)} />}
          </Campo>
          <Campo etiqueta="Repetir contraseña" requerido error={errores.confirmacion}>
            {(id, a) => <input id={id} {...a} type="password" autoComplete="new-password" value={d.confirmacion} onChange={(e) => set('confirmacion', e.target.value)} />}
          </Campo>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.875rem' }}>
            <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} style={{ marginTop: 4 }} />
            <span>Acepto que mis datos personales se usen solo para tramitar la autorización sanitaria (Ley N.° 29733).</span>
          </label>
          <button type="submit" className="btn-primario" disabled={enviando || !acepta}>
            {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
          </button>
        </form>
        <p className="muted" style={{ marginTop: 16 }}>
          ¿Ya tiene cuenta? <Link to="/login">Iniciar sesión</Link>
        </p>
      </div>
    </div>
  );
}
