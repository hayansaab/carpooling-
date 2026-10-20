import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api } from '../utils/api';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<any>;
  verify: (email: string, code: string) => Promise<void>;
  resetPassword: (email: string, code: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<any>;
  logout: () => void;
  updateUser: (updates: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

// Emails are matched case-insensitively, so send them in one canonical form
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      api.setToken(token);
      api.getMe()
        .then(({ user }) => setUser(user))
        .catch(() => {
          api.setToken(null);
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    const response = await api.login({ email: normalizeEmail(email), password });
    if (response.status === 'pending_verification') {
      return response;
    }
    const { token, user } = response;
    api.setToken(token);
    setUser(user);
    return response;
  };

  const verify = async (email: string, code: string) => {
    const { token, user } = await api.verifyEmail({ email: normalizeEmail(email), code });
    api.setToken(token);
    setUser(user);
  };

  const resetPassword = async (email: string, code: string, password: string) => {
    const { token, user } = await api.resetPassword({ email: normalizeEmail(email), code, password });
    api.setToken(token);
    setUser(user);
  };

  const register = async (email: string, password: string, name: string) => {
    const response = await api.register({ email: normalizeEmail(email), password, name });
    if (response.status === 'pending_verification') {
      return response;
    }
    const { token, user } = response;
    api.setToken(token);
    setUser(user);
    return response;
  };

  const logout = () => {
    api.setToken(null);
    setUser(null);
  };

  const updateUser = (updates: Partial<User>) => {
    if (user) {
      setUser({ ...user, ...updates });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        verify,
        resetPassword,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
