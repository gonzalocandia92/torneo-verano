import React from 'react';
import { ArrowLeft, LogIn, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AdminLoginScreenProps {
  onBackToPublic: () => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({ onBackToPublic }) => {
  const { user, authReady, isAdmin, authError, loginWithGoogle, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-2xl font-bold text-slate-950">
            <span className="w-7 h-7 rounded-lg bg-orange-600 text-white flex items-center justify-center text-sm font-bold">
              LB
            </span>
            <span>LigaBase</span>
          </div>
          <button
            type="button"
            onClick={onBackToPublic}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 min-h-[40px] px-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            Portal Público
          </button>
        </div>

        {!authReady ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Verificando sesión...
          </div>
        ) : !user ? (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mb-3">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
                Panel de Administración
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Iniciá sesión con tu cuenta de Google autorizada para gestionar torneos, categorías, planteles por DNI, fixture y resultados.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"
            >
              <LogIn className="w-4 h-4" />
              Continuar con Google
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Acceso exclusivo para cuentas con perfil administrador activo (o el correo inicial autorizado para bootstrap). Cualquier otra cuenta será rechazada automáticamente.
            </p>
          </div>
        ) : !isAdmin ? (
          <div className="space-y-5">
            <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
                Acceso restringido
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                La cuenta <strong className="text-slate-900">{user.email}</strong> no tiene permisos de administrador activos.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
              >
                {authError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onBackToPublic}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition-colors"
              >
                Ir al Portal Público
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Cerrar sesión
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
