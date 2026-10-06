import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Car,
  Search,
  Calendar,
  User,
  BarChart3,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useState } from 'react';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/rides', label: 'Browse Rides', icon: Search, alsoActiveOn: ['/post-ride', '/requests'] },
    { to: '/my-rides', label: 'My Rides', icon: Calendar, alsoActiveOn: [] as string[] },
  ];

  if (user?.isAdmin) {
    navItems.push({ to: '/admin', label: 'Admin', icon: BarChart3, alsoActiveOn: [] });
  }

  const NavLinks = ({ mobile = false }: { mobile?: boolean }) => (
    <>
      {navItems.map(({ to, label, icon: Icon, alsoActiveOn }) => (
        <NavLink
          key={to}
          to={to}
          onClick={() => mobile && setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${isActive || alsoActiveOn.includes(pathname)
              ? 'bg-whitman-blue text-white'
              : 'text-gray-600 hover:bg-gray-100'
            } ${mobile ? 'w-full' : ''}`
          }
        >
          <Icon size={18} />
          {label}
        </NavLink>
      ))}
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-whitman-cream">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <NavLink to="/" className="flex items-center gap-2">
              <div className="bg-whitman-blue p-2 rounded-lg">
                <Car className="text-white" size={24} />
              </div>
              <div className="hidden sm:block">
                <h1 className="font-display text-xl font-bold text-whitman-blue">
                  Whitman Carpool
                </h1>
              </div>
            </NavLink>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1">
              <NavLinks />
            </nav>

            {/* User Menu */}
            <div className="flex items-center gap-2">
              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${isActive
                    ? 'bg-whitman-blue text-white'
                    : 'text-gray-600 hover:bg-gray-100'
                  }`
                }
              >
                <User size={18} />
                <span className="hidden sm:inline">{user?.name?.split(' ')[0]}</span>
              </NavLink>

              <button
                onClick={handleLogout}
                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                title="Log out"
              >
                <LogOut size={18} />
              </button>

              {/* Mobile menu button */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation */}
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-gray-100 px-4 py-3 space-y-1 bg-white">
            <NavLinks mobile />
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-gray-500">
            <p>© {new Date().getFullYear()} Whitman College ASWC sustainability</p>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                Verified Whitman users only
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
