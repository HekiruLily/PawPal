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
import { prepareCustomerHome } from '../api/appointmentApi';
import { observeServices } from '../api/serviceApi';
import type { AuthUser } from '../api/authApi';
import { authStorage } from '../storage';
import { errorMessage } from '../utils/errors';

type AuthState = {
  user: AuthUser | null;
  takeHome?: ReturnType<typeof prepareCustomerHome>['take'];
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
  const preview = React.useRef<ReturnType<typeof prepareCustomerHome> | null>(
    null,
  );
  useEffect(() => {
    let stopCatalog: (() => void) | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    function clearPreview() {
      clearTimeout(expiry);
      stopCatalog?.();
      stopCatalog = undefined;
      preview.current?.cancel();
      preview.current = null;
    }
    configureAuthStorage(authStorage);
    let live = true;
    let stop: (() => void) | undefined;
    // Keep listening for a verified role, but don't block login indefinitely.
    const restoreTimer = setTimeout(() => {
      if (live) {
        setLoading(false);
        setError(
          'Chưa khôi phục được phiên. Kiểm tra mạng hoặc đăng nhập lại.',
        );
      }
    }, 15000);
    try {
      stop = observeAuth(
        value => {
          clearTimeout(restoreTimer);
          if (live) {
            clearPreview();
            if (value?.role === 'customer') {
              // Start both reads before mounting navigation. The catalog observer
              // shares its live Firebase subscription with useServices.
              preview.current = prepareCustomerHome(value.uid);
              expiry = setTimeout(clearPreview, 5000);
              try {
                stopCatalog = observeServices(
                  () => {},
                  () => {},
                );
              } catch {
                // useServices owns the visible error and retry.
              }
            }
            setUser(value);
            setLoading(false);
            setError('');
          }
        },
        reason => {
          clearTimeout(restoreTimer);
          if (live) {
            clearPreview();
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
      clearPreview();
      clearTimeout(restoreTimer);
      stop?.();
    };
  }, []);
  return (
    <AuthContext.Provider
      value={{
        user,
        takeHome: preview.current?.take,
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
