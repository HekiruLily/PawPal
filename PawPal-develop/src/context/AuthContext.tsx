import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  configureAuthStorage,
  googleWebClientId,
  observeAuth,
  login,
  loginWithGoogle,
  register,
  logout,
  resetPassword,
  isFirebaseConfigured,
} from '../api/authApi';
import type { AuthUser } from '../api/authApi';
import { authStorage } from '../storage';
import { errorMessage } from '../utils/errors';

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  error: string;
  configured: boolean;
  googleWebClientId: string;
  login: typeof login;
  loginWithGoogle: typeof loginWithGoogle;
  register: typeof register;
  logout: typeof logout;
  resetPassword: typeof resetPassword;
};
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    configureAuthStorage(authStorage);
    let live = true;
    let stop: (() => void) | undefined;
    // Keep listening for a verified role, but don't block login indefinitely.
    const restoreTimer = setTimeout(() => {
      if (live) {
        setLoading(false);
        setError('Chưa khôi phục được phiên. Kiểm tra mạng hoặc đăng nhập lại.');
      }
    }, 15000);
    try {
      stop = observeAuth(
        value => {
          clearTimeout(restoreTimer);
          if (live) {
            setUser(value);
            setLoading(false);
            setError('');
          }
        },
        reason => {
          clearTimeout(restoreTimer);
          if (live) {
            setUser(null);
            setError(errorMessage(reason));
            setLoading(false);
          }
        },
      );
    } catch (reason) {
      clearTimeout(restoreTimer);
      setError(errorMessage(reason));
      setLoading(false);
    }
    return () => {
      live = false;
      clearTimeout(restoreTimer);
      stop?.();
    };
  }, []);
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        configured: isFirebaseConfigured(),
        googleWebClientId,
        login,
        loginWithGoogle,
        register,
        logout,
        resetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('AuthProvider is missing.');
  }
  return context;
}
