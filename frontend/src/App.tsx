import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Rol } from './api/types';
import { AuthProvider } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { Layout } from './components/Layout';
import { BitacoraPage, CatalogoPage, UsuariosPage } from './pages/admin/AdminPages';
import { AutorizacionesPage, MisAutorizacionesPage } from './pages/autorizaciones/AutorizacionesPages';
import { EstablecimientoDetallePage } from './pages/establecimientos/EstablecimientoDetallePage';
import { EstablecimientoFormPage } from './pages/establecimientos/EstablecimientoFormPage';
import { BuscarEstablecimientosPage, MisEstablecimientosPage } from './pages/establecimientos/EstablecimientosPages';
import { NoEncontradoPage, SinPermisoPage } from './pages/ErrorPages';
import { BandejaPage } from './pages/expedientes/BandejaPage';
import { ExpedientePage } from './pages/expedientes/ExpedientePage';
import { InicioPage } from './pages/InicioPage';
import { InspeccionPage, MisInspeccionesPage } from './pages/inspecciones/InspeccionesPages';
import { LoginPage } from './pages/LoginPage';
import { ConsultaPublicaPage } from './pages/publico/ConsultaPublicaPage';
import { RegistroPage } from './pages/RegistroPage';
import { ReportesPage } from './pages/reportes/ReportesPage';
import { MisSolicitudesPage } from './pages/solicitudes/MisSolicitudesPage';
import { NuevaSolicitudPage } from './pages/solicitudes/NuevaSolicitudPage';
import { TitularPage } from './pages/titular/TitularPage';

const INTERNOS: Rol[] = ['MesaPartes', 'Evaluador', 'Inspector', 'Autoridad', 'Administrador'];

/** Ruta protegida por rol (RNF-04). Sin roles = cualquier usuario autenticado. */
const P = (el: ReactNode, roles?: Rol[]) => <RequireAuth roles={roles}>{el}</RequireAuth>;

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Públicas */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registro" element={<RegistroPage />} />
          <Route path="/consulta-publica" element={<ConsultaPublicaPage />} />

          {/* Internas con plantilla */}
          <Route element={P(<Layout />)}>
            <Route path="/" element={<Navigate to="/inicio" replace />} />
            <Route path="/inicio" element={<InicioPage />} />
            <Route path="/sin-permiso" element={<SinPermisoPage />} />

            {/* M1 */}
            <Route path="/titular" element={P(<TitularPage />, ['Titular'])} />
            <Route path="/establecimientos/mios" element={P(<MisEstablecimientosPage />, ['Titular'])} />
            <Route path="/establecimientos/nuevo" element={P(<EstablecimientoFormPage />, ['Titular'])} />
            <Route path="/establecimientos/:id" element={<EstablecimientoDetallePage />} />
            <Route path="/establecimientos" element={P(<BuscarEstablecimientosPage />, INTERNOS)} />

            {/* M2 / M4 / M6 / M7 */}
            <Route path="/solicitudes" element={P(<MisSolicitudesPage />, ['Titular'])} />
            <Route path="/solicitudes/nueva" element={P(<NuevaSolicitudPage />, ['Titular'])} />
            <Route path="/bandeja" element={P(<BandejaPage />, ['MesaPartes', 'Evaluador', 'Autoridad', 'Administrador'])} />
            <Route path="/expedientes/:id" element={<ExpedientePage />} />

            {/* M5 */}
            <Route path="/inspecciones" element={P(<MisInspeccionesPage />, ['Inspector'])} />
            <Route path="/inspecciones/:id" element={P(<InspeccionPage />, INTERNOS)} />

            {/* M8 */}
            <Route path="/autorizaciones/mias" element={P(<MisAutorizacionesPage />, ['Titular'])} />
            <Route path="/autorizaciones" element={P(<AutorizacionesPage />, INTERNOS)} />

            {/* Transversales */}
            <Route path="/reportes" element={P(<ReportesPage />, ['Autoridad', 'Administrador'])} />
            <Route path="/admin/usuarios" element={P(<UsuariosPage />, ['Administrador'])} />
            <Route path="/admin/catalogo" element={P(<CatalogoPage />, ['Administrador'])} />
            <Route path="/admin/bitacora" element={P(<BitacoraPage />, ['Administrador'])} />
          </Route>

          <Route path="*" element={<NoEncontradoPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
