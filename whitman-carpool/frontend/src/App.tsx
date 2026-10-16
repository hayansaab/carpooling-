import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import RoadScene from './components/RoadScene';
import { Wordmark } from './components/ui';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import HomePage from './pages/HomePage';
import PostRidePage from './pages/PostRidePage';
import RideDetailsPage from './pages/RideDetailsPage';
import MyRidesPage from './pages/MyRidesPage';
import ProfilePage from './pages/ProfilePage';
import AdminDashboard from './pages/AdminDashboard';
import ProfileSetupPage from './pages/ProfileSetupPage';
import HousingPage from './pages/HousingPage';
import PostListingPage from './pages/PostListingPage';
import ListingDetailsPage from './pages/ListingDetailsPage';
import MyHousingPage from './pages/MyHousingPage';
import MarketplacePage from './pages/MarketplacePage';
import PostItemPage from './pages/PostItemPage';
import ItemDetailsPage from './pages/ItemDetailsPage';
import MyMarketplacePage from './pages/MyMarketplacePage';
import LostFoundPage from './pages/LostFoundPage';
import PostLostFoundPage from './pages/PostLostFoundPage';
import LostFoundDetailsPage from './pages/LostFoundDetailsPage';
import MyLostFoundPage from './pages/MyLostFoundPage';
import EventsPage from './pages/EventsPage';
import EventDetailsPage from './pages/EventDetailsPage';
import MyEventsPage from './pages/MyEventsPage';
import InboxPage from './pages/InboxPage';
import HubPage from './pages/HubPage';

// Shown only while a saved session token is being checked with the server.
function SessionCheck() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-whitman-fill">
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

function ProtectedRoute({
  children,
  adminOnly = false,
  allowIncomplete = false,
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
  // Lets someone without a profile photo in, i.e. the setup page itself.
  allowIncomplete?: boolean;
}) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionCheck />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // A profile photo is required before using the app.
  if (!allowIncomplete && !user?.avatarUrl) {
    return <Navigate to="/welcome" replace state={{ from: location.pathname + location.search }} />;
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
    return <Navigate to="/" replace />;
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

      {/* Profile setup, before the rest of the app opens up */}
      <Route
        path="/welcome"
        element={
          <ProtectedRoute allowIncomplete>
            <ProfileSetupPage />
          </ProtectedRoute>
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
        <Route index element={<HubPage />} />
        <Route path="rides" element={<HomePage />} />
        <Route path="rides/:id" element={<RideDetailsPage />} />
        <Route path="post-ride" element={<PostRidePage />} />
        <Route path="requests" element={<Navigate to="/rides?view=requests" replace />} />
        <Route path="my-rides" element={<MyRidesPage />} />
        <Route path="housing" element={<HousingPage />} />
        <Route path="housing/new" element={<PostListingPage />} />
        <Route path="housing/mine" element={<MyHousingPage />} />
        <Route path="housing/:id" element={<ListingDetailsPage />} />
        <Route path="housing/:id/edit" element={<PostListingPage />} />
        <Route path="marketplace" element={<MarketplacePage />} />
        <Route path="marketplace/new" element={<PostItemPage />} />
        <Route path="marketplace/mine" element={<MyMarketplacePage />} />
        <Route path="marketplace/:id" element={<ItemDetailsPage />} />
        <Route path="marketplace/:id/edit" element={<PostItemPage />} />
        <Route path="lost-found" element={<LostFoundPage />} />
        <Route path="lost-found/new" element={<PostLostFoundPage />} />
        <Route path="lost-found/mine" element={<MyLostFoundPage />} />
        <Route path="lost-found/:id" element={<LostFoundDetailsPage />} />
        <Route path="lost-found/:id/edit" element={<PostLostFoundPage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/going" element={<MyEventsPage />} />
        <Route path="events/:id" element={<EventDetailsPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="inbox/:id" element={<InboxPage />} />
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
