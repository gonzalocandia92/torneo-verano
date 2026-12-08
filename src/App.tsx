import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicPortal } from './components/public/PublicPortal';
import { AdminLoginScreen } from './components/admin/AdminLoginScreen';
import { AdminPanel } from './components/admin/AdminPanel';
import { DelegatePortal } from './components/delegate/DelegatePortal';
import type { PublicTournamentSnapshot } from './domain/types';
import { buildSeedDataset } from './domain/seedData';
import { fetchPublicSnapshot } from './services/tournamentService';

type AppRoute = 'public' | 'admin' | 'delegado';

const EMPTY_SNAPSHOT: PublicTournamentSnapshot = {
  torneos: [],
  categorias: [],
  zonas: [],
  equipos: [],
  inscripciones: [],
  planteles: [],
  partidos: [],
};

function getRouteFromPath(): AppRoute {
  const path = window.location.pathname;
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/delegado')) return 'delegado';
  return 'public';
}

function hasPreviewParam(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('preview') === '1' || params.get('autostart') === '1';
}

const AppShell: React.FC = () => {
  const { isAdmin, isDelegate, authReady } = useAuth();
  const [route, setRoute] = useState<AppRoute>(() => getRouteFromPath());
  const [liveData, setLiveData] = useState<PublicTournamentSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState<boolean>(() => hasPreviewParam());

  const loadPublicData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchPublicSnapshot();
      setLiveData(snap);
      if (snap.torneos.length > 0) {
        setPreviewEnabled(false);
      }
    } catch (err) {
      console.error('Error cargando datos públicos:', err);
      setError('No pudimos conectar con la base de datos. Verificá tu conexión e intentá nuevamente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getRouteFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((target: AppRoute) => {
    setRoute(target);
    const nextPath = target === 'admin' ? '/admin' : target === 'delegado' ? '/delegado' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  }, []);

  // Automatically direct authenticated delegates signing in via /admin to /delegado,
  // and admins signing in via /delegado to /admin.
  useEffect(() => {
    if (!authReady) return;
    if (route === 'admin' && isDelegate && !isAdmin) {
      navigateTo('delegado');
    } else if (route === 'delegado' && isAdmin) {
      navigateTo('admin');
    }
  }, [authReady, route, isAdmin, isDelegate, navigateTo]);

  const previewData = useMemo<PublicTournamentSnapshot>(() => {
    const seed = buildSeedDataset();
    return {
      torneos: seed.torneos,
      categorias: seed.categorias,
      zonas: seed.zonas,
      equipos: seed.equipos,
      inscripciones: seed.inscripciones,
      planteles: seed.planteles,
      partidos: seed.partidos,
    };
  }, []);

  const isShowingPreview = previewEnabled && liveData.torneos.length === 0;
  const activePublicData = isShowingPreview ? previewData : liveData;

  if (route === 'admin') {
    if (!authReady || !isAdmin) {
      return <AdminLoginScreen context="admin" onBackToPublic={() => navigateTo('public')} />;
    }
    return (
      <AdminPanel
        data={liveData}
        onRefreshPublic={loadPublicData}
        onExitToPublic={() => navigateTo('public')}
      />
    );
  }

  if (route === 'delegado') {
    if (!authReady || !isDelegate) {
      return <AdminLoginScreen context="delegado" onBackToPublic={() => navigateTo('public')} />;
    }
    return (
      <DelegatePortal
        data={liveData}
        onRefreshPublic={loadPublicData}
        onExitToPublic={() => navigateTo('public')}
      />
    );
  }

  return (
    <PublicPortal
      data={activePublicData}
      loading={loading}
      error={error}
      isPreviewMode={isShowingPreview}
      isAdmin={isAdmin}
      isDelegate={isDelegate}
      onEnterAdmin={() => navigateTo('admin')}
      onEnterDelegate={() => navigateTo('delegado')}
      onEnablePreview={() => setPreviewEnabled(true)}
      onExitPreview={() => setPreviewEnabled(false)}
      onRetry={() => void loadPublicData()}
    />
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  </ErrorBoundary>
);

export default App;
