import { Link } from 'react-router-dom';

export function SinPermisoPage() {
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h1>Acceso no permitido</h1>
      <p>Su rol no tiene acceso a esta pantalla. Si cree que es un error, contacte al administrador del sistema.</p>
      <Link to="/inicio" className="btn">Volver al inicio</Link>
    </div>
  );
}

export function NoEncontradoPage() {
  return (
    <div className="card" style={{ maxWidth: 560, margin: '40px auto' }}>
      <h1>Página no encontrada</h1>
      <p>La dirección que ingresó no existe.</p>
      <Link to="/" className="btn">Ir al inicio</Link>
    </div>
  );
}
