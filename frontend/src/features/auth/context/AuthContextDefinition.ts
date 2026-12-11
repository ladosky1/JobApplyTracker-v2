import { createContext } from 'react';
import type { AuthUser, LoginRequest } from '../types/auth.types';

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  updateUser: (user: AuthUser) => void;
  login: (payload: LoginRequest) => Promise<void>;
  clearAuth: () => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);