import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import RoadScene from './components/RoadScene';
import { Wordmark } from './components/ui';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import BrowseRidesPage from './pages/BrowseRidesPage';
import PostRidePage from './pages/PostRidePage';
import RideDetailsPage from './pages/RideDetailsPage';
import RideRequestsPage from './pages/RideRequestsPage';
import MyRidesPage from './pages/MyRidesPage';
import ProfilePage from './pages/ProfilePage';
import AdminDashboard from './pages/AdminDashboard';

// Shown only while a saved session token is being checked with the server.
function SessionCheck() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-whitman-blue">
      <Wordmark tone="light" />
      <div className="mt-8 w-full max-w-md overflow-hidden">
        <RoadScene driving />
        <p role="status" className="bg-[#001a3a] py-2.5 text-center text-sm font-semibold text-white/90">
          Checking your session…
        </p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <SessionCheck />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && !user?.isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <SessionCheck />;
  }

  if (isAuthenticated) {
    return <Navigate to="/rides" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicRoute>
            <RegisterPage />
          </PublicRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicRoute>
            <ForgotPasswordPage />
          </PublicRoute>
        }
      />

      {/* Protected routes with layout */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/rides" replace />} />
        <Route path="rides" element={<BrowseRidesPage />} />
        <Route path="rides/:id" element={<RideDetailsPage />} />
        <Route path="post-ride" element={<PostRidePage />} />
        <Route path="requests" element={<RideRequestsPage />} />
        <Route path="my-rides" element={<MyRidesPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route
          path="admin"
          element={
            <ProtectedRoute adminOnly>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
