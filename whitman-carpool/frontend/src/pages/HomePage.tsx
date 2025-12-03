import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Car, Users, Leaf, Shield, ArrowRight } from 'lucide-react';

export default function HomePage() {
  const { user } = useAuth();

  return (
    <div className="animate-fade-in">
      {/* Hero */}
      <div className="text-center mb-12">
        <h1 className="font-display text-4xl md:text-5xl font-bold text-whitman-blue mb-4">
          Welcome back, {user?.name?.split(' ')[0]}!
        </h1>
        <p className="text-xl text-gray-600 max-w-2xl mx-auto">
          Share rides with fellow Whitman students. Save money, reduce emissions, and build community.
        </p>
      </div>

      {/* Quick Actions */}
      <div className="grid md:grid-cols-2 gap-6 mb-12">
        <Link
          to="/rides"
          className="card-hover p-8 flex items-start gap-4 group"
        >
          <div className="p-3 bg-whitman-blue/10 rounded-xl group-hover:bg-whitman-blue/20 transition-colors">
            <Car className="text-whitman-blue" size={28} />
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-semibold text-gray-900 mb-2 group-hover:text-whitman-blue transition-colors">
              Find a Ride
            </h2>
            <p className="text-gray-600">
              Browse available rides to airports, cities, or anywhere you need to go.
            </p>
          </div>
          <ArrowRight className="text-gray-400 group-hover:text-whitman-blue group-hover:translate-x-1 transition-all" />
        </Link>

        <Link
          to="/post-ride"
          className="card-hover p-8 flex items-start gap-4 group"
        >
          <div className="p-3 bg-whitman-gold/20 rounded-xl group-hover:bg-whitman-gold/30 transition-colors">
            <Users className="text-accent-700" size={28} />
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-semibold text-gray-900 mb-2 group-hover:text-whitman-blue transition-colors">
              Offer a Ride
            </h2>
            <p className="text-gray-600">
              Driving somewhere? Share your trip and help fellow students get there.
            </p>
          </div>
          <ArrowRight className="text-gray-400 group-hover:text-whitman-blue group-hover:translate-x-1 transition-all" />
        </Link>
      </div>

      {/* Features */}
      <div className="grid sm:grid-cols-3 gap-6">
        <div className="card p-6 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-green-100 rounded-xl mb-4">
            <Leaf className="text-green-600" size={24} />
          </div>
          <h3 className="font-semibold text-gray-900 mb-2">Sustainable</h3>
          <p className="text-sm text-gray-600">
            Every shared ride reduces carbon emissions and supports Whitman's climate goals.
          </p>
        </div>

        <div className="card p-6 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-blue-100 rounded-xl mb-4">
            <Shield className="text-blue-600" size={24} />
          </div>
          <h3 className="font-semibold text-gray-900 mb-2">Safe & Verified</h3>
          <p className="text-sm text-gray-600">
            Only Whitman students with verified accounts can access the platform.
          </p>
        </div>

        <div className="card p-6 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-purple-100 rounded-xl mb-4">
            <Users className="text-purple-600" size={24} />
          </div>
          <h3 className="font-semibold text-gray-900 mb-2">Community</h3>
          <p className="text-sm text-gray-600">
            Connect with students across all years and build lasting relationships.
          </p>
        </div>
      </div>
    </div>
  );
}
