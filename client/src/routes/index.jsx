import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/common/LoadingSpinner';
import PrivateRoute from './PrivateRoute';
import RoleRoute from './RoleRoute';
import { ROLES, ROLE_DEFAULT_PATH } from '../utils/constants';

// ── Auth pages ───────────────────────────────────────────────────────────────
import LoginPage from '../pages/auth/LoginPage';
import GuestRegistrationPage from '../pages/auth/GuestRegistrationPage';

// ── Shared state and route errors ─────────────────────────────────────────────
import NotFoundPage from '../pages/common/NotFoundPage';
import UnauthorizedPage from '../pages/common/UnauthorizedPage';

// ── Public ────────────────────────────────────────────────────────────────────
import HomePage from '../pages/public/HomePage';
import HotelsPage from '../pages/public/HotelsPage';
import HotelDetailPage from '../pages/public/HotelDetailPage';
import RoomDetailPage from '../pages/public/RoomDetailPage';
import BookingPage from '../pages/public/BookingPage';

const PortalPage = lazy(() => import('../pages/portals/PortalPage'));
const DesignSystemPreviewPage = lazy(() => import('../pages/dev/DesignSystemPreviewPage'));

const DashboardRedirect = () => {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? (
    <Navigate to={ROLE_DEFAULT_PATH[user.role] || '/'} replace />
  ) : (
    <Navigate to="/login" replace />
  );
};

const AppRouter = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingSpinner fullPage showLabel label="Loading workspace…" />}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<HomePage />} />
          <Route path="/hotels" element={<HotelsPage />} />
          <Route path="/hotels/:hotelSlug" element={<HotelDetailPage />} />
          <Route path="/hotels/:hotelSlug/rooms/:roomSlug" element={<RoomDetailPage />} />
          <Route path="/booking" element={<BookingPage />} />

          {/* Development-only Design System showcase */}
          {import.meta.env.DEV && (
            <Route path="/design-system" element={<DesignSystemPreviewPage />} />
          )}

          {/* Auth */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<GuestRegistrationPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* ── Protected role portals ──────────────────────────────────────── */}
          <Route element={<PrivateRoute />}>
            <Route element={<RoleRoute allowedRoles={[ROLES.GUEST]} />}>
              <Route path="/guest/*" element={<PortalPage />} />
            </Route>
            <Route element={<RoleRoute allowedRoles={[ROLES.STAFF]} />}>
              <Route path="/staff/*" element={<PortalPage />} />
            </Route>
            <Route path="/reception/*" element={<Navigate to="/staff" replace />} />
            <Route path="/housekeeping/*" element={<Navigate to="/staff" replace />} />
            <Route path="/manager/*" element={<Navigate to="/staff" replace />} />
            <Route element={<RoleRoute allowedRoles={[ROLES.HOTEL_ADMIN]} />}>
              <Route path="/hotel-admin/*" element={<PortalPage />} />
            </Route>
            <Route element={<RoleRoute allowedRoles={[ROLES.SUPER_ADMIN]} />}>
              <Route path="/super-admin/*" element={<PortalPage />} />
            </Route>

            {/* Dashboard redirect based on role */}
            <Route path="/dashboard" element={<DashboardRedirect />} />
          </Route>

          {/* 404 */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default AppRouter;
