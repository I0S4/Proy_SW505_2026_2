import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Alerta, Campo, ErrorApi } from '../components/ui';
import { Logo, MODO_MOCK } from '../components/Layout';
import { useAccion } from '../hooks/useAsync';

const CUENTAS_DEMO: [string, string][] = [
  ['titular@demo.pe', 'Titular con establecimiento'],
  ['titular2@demo.pe', 'Titular nuevo'],
  ['mesa@salud.gob.pe', 'Mesa de partes'],
  ['evaluador@salud.gob.pe', 'Evaluador'],
  ['inspector@salud.gob.pe', 'Inspector'],
  ['autoridad@salud.gob.pe', 'Autoridad'],
  ['admin@salud.gob.pe', 'Administrador'],
];

const MOTIVOS: Record<string, string> = {
  inactividad: 'Su sesión se cerró tras 15 minutos de inactividad. Inicie sesión nuevamente.',
  expirada: 'Su sesión expiró. Inicie sesión nuevamente.',
  manual: 'Cerró sesión correctamente.',
};

/** CUS-01 Iniciar sesión */
export function LoginPage() {
  const { usuario, login, motivoCierre } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  // Volver a la página anterior solo si la sesión venció; tras un cierre manual puede entrar otra
  // persona, que no debe aparecer en la pantalla del usuario anterior. Se calcula una vez al abrir.
  const [desde] = useState(() => (motivoCierre === 'manual' ? null : (loc.state as { desde?: string } | null)?.desde) ?? '/inicio');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { enviando, error, ejecutar } = useAccion();

  if (usuario) return <Navigate to={desde} replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const u = await ejecutar(() => login(email.trim(), password));
    if (u) nav(desde, { replace: true });
  };

  const reiniciarDemo = async () => {
    const m = await import('../mocks/server');
    m.reiniciarMock();
    window.location.reload();
  };

  return (
    <div className="login">
      <div className="card">
        <div className="logo" style={{ color: 'var(--c-primario)' }}>
          <Logo size={36} />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Autorización Sanitaria</h1>
            <span className="muted">Establecimientos privados de salud</span>
          </div>
        </div>
        {motivoCierre && <Alerta tipo={motivoCierre === 'manual' ? 'ok' : 'warn'}>{MOTIVOS[motivoCierre]}</Alerta>}
        <ErrorApi error={error} />
        <form onSubmit={enviar} className="grid" noValidate>
          <Campo etiqueta="Correo electrónico" requerido>
            {(id) => <input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />}
          </Campo>
          <Campo etiqueta="Contraseña" requerido>
            {(id) => (
              <input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            )}
          </Campo>
          <button type="submit" className="btn-primario" disabled={enviando || !email || !password}>
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
        <p className="muted" style={{ marginTop: 16 }}>
          ¿Es titular y aún no tiene cuenta? <Link to="/registro">Crear una cuenta</Link>
        </p>
        <p className="muted">
          ¿Busca un establecimiento autorizado? <Link to="/consulta-publica">Consulta pública sin iniciar sesión</Link>
        </p>
        {MODO_MOCK && (
          <div className="demo-cuentas">
            <strong>Modo demostración.</strong> Contraseña de todas las cuentas: <code>Demo123!</code>
            <div>
              {CUENTAS_DEMO.map(([correo, etiqueta]) => (
                <button
                  key={correo}
                  type="button"
                  className="btn-sm"
                  title={correo}
                  onClick={() => {
                    setEmail(correo);
                    setPassword('Demo123!');
                  }}
                >
                  {etiqueta}
                </button>
              ))}
            </div>
            <button type="button" className="btn-link" onClick={reiniciarDemo} style={{ marginTop: 6 }}>
              Reiniciar datos de demostración
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
