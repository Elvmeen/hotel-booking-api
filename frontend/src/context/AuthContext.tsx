import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useLocation } from 'wouter';
import { api, getToken, setToken, clearToken } from '@/lib/api';
import type { User, AuthPortal } from '@/lib/api';
import { useQueryClient } from '@tanstack/react-query';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  portal: AuthPortal;
  login: (token: string, user: User) => void;
  updateUser: (user: User) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const [location] = useLocation();
  const portal: AuthPortal = location.startsWith('/admin') ? 'admin' : 'customer';
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearPrivateQueries = () => {
    queryClient.removeQueries({ queryKey: ['my-bookings'] });
    queryClient.removeQueries({ queryKey: ['admin-bookings'] });
    queryClient.removeQueries({ queryKey: ['admin-users'] });
    queryClient.removeQueries({ queryKey: ['admin-rooms'] });
  };

  useEffect(() => {
    let active = true;
    setUser(null);
    setIsLoading(true);
    clearPrivateQueries();
    const token = getToken(portal);
    if (!token) {
      setIsLoading(false);
      return () => { active = false; };
    }
    api.getMe(portal).then(userData => {
      if (!active) return;
      // A token issued for one portal must never hydrate the other portal.
      if (userData.portal !== portal || (portal === 'admin' && userData.role !== 'admin')) {
        clearToken(portal);
        setUser(null);
      } else {
        setUser(userData);
      }
    }).catch(() => {
      if (active) {
        clearToken(portal);
        setUser(null);
      }
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [portal]);

  const login = (token: string, userData: User) => {
    const targetPortal: AuthPortal = userData.portal === 'admin' && userData.role === 'admin' ? 'admin' : 'customer';
    setToken(token, targetPortal);
    setUser(userData);
    clearPrivateQueries();
  };

  const updateUser = (userData: User) => setUser(userData);

  const logout = async () => {
    await api.logout(portal);
    setUser(null);
    clearPrivateQueries();
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, portal, login, updateUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
