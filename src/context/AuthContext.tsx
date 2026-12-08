import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import type { PerfilUsuario } from '../domain/types';
import { resolveOrBootstrapUserProfile } from '../services/tournamentService';

interface AuthContextValue {
  user: User | null;
  profile: PerfilUsuario | null;
  authReady: boolean;
  isAdmin: boolean;
  isDelegate: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PerfilUsuario | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const resolved = await resolveOrBootstrapUserProfile(firebaseUser);
        setProfile(resolved);
      } catch (err) {
        console.error('Error al cargar perfil de usuario:', err);
        setProfile(null);
        setAuthError('No pudimos verificar tus permisos de acceso. Intentá nuevamente.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const loginWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      setAuthError('No se pudo completar el inicio de sesión con Google.');
      console.error('Google Sign-In error:', err);
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const isAdmin = Boolean(profile && profile.rol === 'admin' && profile.activo);
  const isDelegate = Boolean(
    profile && profile.rol === 'delegado' && profile.activo && profile.equipo_id
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isDelegate,
        authError,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}
