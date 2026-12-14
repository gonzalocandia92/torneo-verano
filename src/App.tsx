import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicPortal } from './components/public/PublicPortal';
import { AdminLoginScreen } from './components/admin/AdminLoginScreen';
import type { Equipo, PublicStatsDoc, PublicTournamentSnapshot } from './domain/types';
import { buildSeedDataset } from './domain/seedData';
import {
  buildPublicStatsPayload,
  mergeTorneoDocIntoSnapshot,
  toPublicTorneoSummary,
} from './domain/publicSnapshots';
import {
  fetchAllPublicSnapshotsWithStatus,
  fetchPublicInitialPortalData,
  fetchPublicTorneoDoc,
} from './services/tournamentService';

const AdminPanel = React.lazy(() =>
  import('./components/admin/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

const DelegatePortal = React.lazy(() =>
  import('./components/delegate/DelegatePortal').then((m) => ({ default: m.DelegatePortal }))
);

const PanelSuspenseFallback: React.FC = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
    <div className="text-center space-y-2">
      <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-orange-600 animate-spin mx-auto" />
      <p className="text-sm font-medium text-slate-500">Cargando panel...</p>
    </div>
  </div>
);

type AppRoute = 'public' | 'admin' | 'delegado';

const EMPTY_SNAPSHOT: PublicTournamentSnapshot = {
  torneos: [],
  torneoIndex: [],
  categorias: [],
  zonas: [],
  equipos: [],
  inscripciones: [],
  planteles: [],
  partidos: [],
  actualizado_en: null,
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
  const [missingPublicDocs, setMissingPublicDocs] = useState<string[]>([]);
  const [loadedAllTorneos, setLoadedAllTorneos] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingTorneo, setLoadingTorneo] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewEnabled, setPreviewEnabled] = useState<boolean>(() => hasPreviewParam());

  // Initial load for Public Portal: exactly 3 Firestore reads (_index, _equipos, active torneo)
  // or 0 reads when served from 5-minute sessionStorage cache.
  const loadPublicInitial = useCallback(
    async (options?: { preferredTorneoId?: string; forceRefresh?: boolean }) => {
      const isManualRefresh = Boolean(options?.forceRefresh);
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const snap = await fetchPublicInitialPortalData(options);
        setLiveData(snap);
        setLoadedAllTorneos(
          (snap.torneoIndex?.length ?? snap.torneos.length) <= snap.torneos.length
        );
        if (snap.torneos.length > 0) {
          setPreviewEnabled(false);
        }
        if (isManualRefresh) {
          setRefreshVersion((v) => v + 1);
        }
      } catch (err) {
        console.error('Error cargando datos públicos:', err);
        setError(
          'No pudimos conectar con la base de datos. Verificá tu conexión e intentá nuevamente.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  // Admin & Delegate load: _index + _equipos + all public_snapshots/{torneoId} (never base collections or planteles)
  const loadAllSnapshots = useCallback(async (forceRefresh = false) => {
    setError(null);
    try {
      const { snapshot, missingPublicDocs: missing } =
        await fetchAllPublicSnapshotsWithStatus(forceRefresh);
      setLiveData(snapshot);
      setMissingPublicDocs(missing);
      setLoadedAllTorneos(true);
      if (snapshot.torneos.length > 0) {
        setPreviewEnabled(false);
      }
      if (forceRefresh) {
        setRefreshVersion((v) => v + 1);
      }
    } catch (err) {
      console.error('Error cargando snapshots:', err);
      setError(
        'No pudimos conectar con la base de datos. Verificá tu conexión e intentá nuevamente.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // On-demand single-tournament fetch when user switches tournament in Public Portal (+1 read)
  const handleSelectPublicTorneo = useCallback(
    async (torneoId: string) => {
      if (!torneoId) return;
      if (liveData.torneos.some((t) => t.id === torneoId)) return;

      setLoadingTorneo(true);
      try {
        const doc = await fetchPublicTorneoDoc(torneoId, false);
        if (doc) {
          setLiveData((prev) => mergeTorneoDocIntoSnapshot(prev, doc));
        }
      } catch (err) {
        console.error('Error cargando torneo seleccionado:', err);
      } finally {
        setLoadingTorneo(false);
      }
    },
    [liveData.torneos]
  );

  // Initial mount fetch: 3 reads on public route, or full snapshots when opening directly on /admin or /delegado
  useEffect(() => {
    const initialRoute = getRouteFromPath();
    if (initialRoute === 'public') {
      void loadPublicInitial();
    } else {
      void loadAllSnapshots(false);
    }
  }, [loadPublicInitial, loadAllSnapshots]);

  // If user navigates from Public Portal into Admin/Delegate and not all tournaments were loaded yet, fetch remaining ones.
  useEffect(() => {
    if (!authReady) return;
    if ((route === 'admin' && isAdmin) || (route === 'delegado' && isDelegate)) {
      if (!loadedAllTorneos) {
        void loadAllSnapshots(false);
      }
    }
  }, [authReady, route, isAdmin, isDelegate, loadedAllTorneos, loadAllSnapshots]);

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

  const previewBundle = useMemo<{
    snapshot: PublicTournamentSnapshot;
    statsByCategory: Record<string, PublicStatsDoc>;
  }>(() => {
    const seed = buildSeedDataset();
    const nowIso = new Date().toISOString();
    const statsByCategory: Record<string, PublicStatsDoc> = {};
    for (const cat of seed.categorias) {
      const payload = buildPublicStatsPayload({
        categoriaId: cat.id,
        estadisticas: seed.estadisticas,
        planteles: seed.planteles,
      });
      statsByCategory[cat.id] = {
        ...payload,
        actualizado_en: nowIso,
      };
    }
    return {
      snapshot: {
        torneos: seed.torneos,
        torneoIndex: seed.torneos.map(toPublicTorneoSummary),
        categorias: seed.categorias,
        zonas: seed.zonas,
        equipos: seed.equipos,
        inscripciones: seed.inscripciones,
        planteles: seed.planteles,
        partidos: seed.partidos,
        actualizado_en: nowIso,
      },
      statsByCategory,
    };
  }, []);

  const handlePatchSnapshot = useCallback(
    (updater: (prev: PublicTournamentSnapshot) => PublicTournamentSnapshot) => {
      setLiveData((prev) => ({
        ...updater(prev),
        actualizado_en: new Date().toISOString(),
      }));
    },
    []
  );

  const handleEquipoUpdated = useCallback((updated: Equipo) => {
    setLiveData((prev) => ({
      ...prev,
      equipos: prev.equipos.map((e) => (e.id === updated.id ? updated : e)),
    }));
  }, []);

  const isShowingPreview = previewEnabled && liveData.torneos.length === 0;
  const activePublicData = isShowingPreview ? previewBundle.snapshot : liveData;

  if (route === 'admin') {
    if (!authReady || !isAdmin) {
      return <AdminLoginScreen context="admin" onBackToPublic={() => navigateTo('public')} />;
    }
    return (
      <Suspense fallback={<PanelSuspenseFallback />}>
        <AdminPanel
          data={liveData}
          missingPublicDocs={missingPublicDocs}
          onPatchSnapshot={handlePatchSnapshot}
          onRefreshPublic={() => loadAllSnapshots(true)}
          onExitToPublic={() => navigateTo('public')}
        />
      </Suspense>
    );
  }

  if (route === 'delegado') {
    if (!authReady || !isDelegate) {
      return <AdminLoginScreen context="delegado" onBackToPublic={() => navigateTo('public')} />;
    }
    return (
      <Suspense fallback={<PanelSuspenseFallback />}>
        <DelegatePortal
          data={liveData}
          onEquipoUpdated={handleEquipoUpdated}
          onExitToPublic={() => navigateTo('public')}
        />
      </Suspense>
    );
  }

  return (
    <PublicPortal
      data={activePublicData}
      previewStatsByCategory={isShowingPreview ? previewBundle.statsByCategory : undefined}
      loading={loading}
      refreshing={refreshing}
      loadingTorneo={loadingTorneo}
      refreshVersion={refreshVersion}
      error={error}
      isPreviewMode={isShowingPreview}
      isAdmin={isAdmin}
      isDelegate={isDelegate}
      onEnterAdmin={() => navigateTo('admin')}
      onEnterDelegate={() => navigateTo('delegado')}
      onEnablePreview={() => setPreviewEnabled(true)}
      onExitPreview={() => setPreviewEnabled(false)}
      onSelectTorneo={(torneoId) => void handleSelectPublicTorneo(torneoId)}
      onForceRefresh={(activeTorneoId) =>
        void loadPublicInitial({ preferredTorneoId: activeTorneoId, forceRefresh: true })
      }
      onRetry={() => void loadPublicInitial({ forceRefresh: true })}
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
