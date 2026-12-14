import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Eye,
  GitBranch,
  Lock,
  Medal,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  Partido,
  PlantelJugador,
  PublicStatsDoc,
  PublicTournamentSnapshot,
} from '../../domain/types';
import { isSafeHttpUrl, selectDefaultTournament } from '../../domain/validation';
import { buildThemeCssVariables } from '../../domain/theme';
import { fetchPublicStats } from '../../services/tournamentService';
import { TORNEO_ESTADO_LABEL } from '../shared/Badges';
import { FixtureView } from './FixtureView';
import { StandingsView } from './StandingsView';
import { PlayoffsView } from './PlayoffsView';
import { LeadersView } from './ScorersView';
import { TeamsView } from './TeamsView';
import { TeamProfileView } from './TeamProfileView';
import { MatchDetailModal } from './MatchDetailModal';

export type PublicTab = 'fixture' | 'posiciones' | 'playoffs' | 'lideres' | 'equipos';

interface PublicPortalProps {
  data: PublicTournamentSnapshot;
  previewStatsByCategory?: Record<string, PublicStatsDoc>;
  loading: boolean;
  refreshing?: boolean;
  loadingTorneo?: boolean;
  refreshVersion: number;
  error: string | null;
  isPreviewMode: boolean;
  isAdmin: boolean;
  isDelegate: boolean;
  onEnterAdmin: () => void;
  onEnterDelegate: () => void;
  onEnablePreview: () => void;
  onExitPreview: () => void;
  onSelectTorneo: (torneoId: string) => void;
  onForceRefresh: (activeTorneoId?: string) => void;
  onRetry: () => void;
}

function formatUpdatedTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PublicPortal: React.FC<PublicPortalProps> = ({
  data,
  previewStatsByCategory,
  loading,
  refreshing = false,
  loadingTorneo = false,
  refreshVersion,
  error,
  isPreviewMode,
  isAdmin,
  isDelegate,
  onEnterAdmin,
  onEnterDelegate,
  onEnablePreview,
  onExitPreview,
  onSelectTorneo,
  onForceRefresh,
  onRetry,
}) => {
  const [activeTab, setActiveTab] = useState<PublicTab>('fixture');
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>('');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [selectedTeamInscripcionId, setSelectedTeamInscripcionId] = useState<string | null>(null);
  const [selectedMatchForDetail, setSelectedMatchForDetail] = useState<Partido | null>(null);
  const [rosterCache, setRosterCache] = useState<Record<string, PlantelJugador[]>>({});
  const [statsCache, setStatsCache] = useState<Record<string, PublicStatsDoc | null>>({});
  const [loadingStatsCatId, setLoadingStatsCatId] = useState<string | null>(null);
  const [statsErrorByCat, setStatsErrorByCat] = useState<Record<string, string | null>>({});
  const [bannerFailed, setBannerFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const statsCacheRef = useRef(statsCache);
  statsCacheRef.current = statsCache;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const activeCategoriaIdRef = useRef<string | null>(null);
  const selectedMatchCatIdRef = useRef<string | null>(null);

  const handleRosterLoaded = useCallback((inscripcionId: string, rows: PlantelJugador[]) => {
    setRosterCache((prev) => ({ ...prev, [inscripcionId]: rows }));
  }, []);

  const ensureCategoryStats = useCallback(
    async (categoriaId: string, forceRefresh = false) => {
      if (!categoriaId || isPreviewMode) return;
      if (!forceRefresh && Object.prototype.hasOwnProperty.call(statsCacheRef.current, categoriaId)) {
        return;
      }
      setLoadingStatsCatId(categoriaId);
      setStatsErrorByCat((prev) => ({ ...prev, [categoriaId]: null }));
      try {
        const doc = await fetchPublicStats(categoriaId, forceRefresh);
        setStatsCache((prev) => ({ ...prev, [categoriaId]: doc }));
      } catch (err) {
        console.error('Error al cargar estadísticas públicas:', err);
        setStatsErrorByCat((prev) => ({
          ...prev,
          [categoriaId]:
            'No pudimos cargar las estadísticas de esta categoría. Reintentá en unos segundos.',
        }));
      } finally {
        setLoadingStatsCatId((current) => (current === categoriaId ? null : current));
      }
    },
    [isPreviewMode]
  );

  const torneoOptions = useMemo(() => {
    if (data.torneoIndex && data.torneoIndex.length > 0) {
      return data.torneoIndex;
    }
    return data.torneos;
  }, [data.torneoIndex, data.torneos]);

  const activeTorneo = useMemo(() => {
    if (selectedTorneoId) {
      const found = data.torneos.find((t) => t.id === selectedTorneoId);
      if (found) return found;
    }
    return selectDefaultTournament(data.torneos);
  }, [data.torneos, selectedTorneoId]);

  const themeCssVars = useMemo(
    () => buildThemeCssVariables(activeTorneo?.tema_visual),
    [activeTorneo?.tema_visual]
  );

  const safeBannerUrl = useMemo(() => {
    const raw = activeTorneo?.tema_visual?.banner_url;
    return raw && isSafeHttpUrl(raw) ? raw : null;
  }, [activeTorneo?.tema_visual?.banner_url]);

  const safeLogoUrl = useMemo(() => {
    const raw = activeTorneo?.logo_url;
    return raw && isSafeHttpUrl(raw) ? raw : null;
  }, [activeTorneo?.logo_url]);

  const headerInitials = useMemo(() => {
    if (!activeTorneo?.nombre) return 'LB';
    const words = activeTorneo.nombre.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    return words[0].slice(0, 2).toUpperCase();
  }, [activeTorneo?.nombre]);

  useEffect(() => {
    setBannerFailed(false);
  }, [safeBannerUrl]);

  useEffect(() => {
    setLogoFailed(false);
  }, [safeLogoUrl]);

  const selectorTorneoValue = selectedTorneoId || activeTorneo?.id || '';

  const categoriasForTorneo = useMemo(() => {
    if (!activeTorneo) return [];
    return data.categorias.filter((c) => c.torneo_id === activeTorneo.id);
  }, [data.categorias, activeTorneo]);

  const torneoCategoriaIdSet = useMemo(
    () => new Set(categoriasForTorneo.map((c) => c.id)),
    [categoriasForTorneo]
  );

  const allTorneoInscripciones = useMemo(
    () => data.inscripciones.filter((i) => torneoCategoriaIdSet.has(i.categoria_id)),
    [data.inscripciones, torneoCategoriaIdSet]
  );

  const allTorneoPartidos = useMemo(
    () => data.partidos.filter((p) => torneoCategoriaIdSet.has(p.categoria_id)),
    [data.partidos, torneoCategoriaIdSet]
  );

  const activeCategoria = useMemo(() => {
    if (selectedCategoriaId) {
      const found = categoriasForTorneo.find((c) => c.id === selectedCategoriaId);
      if (found) return found;
    }
    return categoriasForTorneo[0] ?? null;
  }, [categoriasForTorneo, selectedCategoriaId]);

  activeCategoriaIdRef.current = activeCategoria?.id ?? null;
  selectedMatchCatIdRef.current = selectedMatchForDetail?.categoria_id ?? null;

  // Clear in-memory caches and immediately force-refetch active stats on manual refresh (A.5.1)
  useEffect(() => {
    if (refreshVersion === 0) return;
    statsCacheRef.current = {};
    setRosterCache({});
    setStatsCache({});
    setStatsErrorByCat({});
    const currentCatId = activeCategoriaIdRef.current;
    const modalCatId = selectedMatchCatIdRef.current;
    if (activeTabRef.current === 'lideres' && currentCatId) {
      void ensureCategoryStats(currentCatId, true);
    }
    if (modalCatId && modalCatId !== currentCatId) {
      void ensureCategoryStats(modalCatId, true);
    } else if (modalCatId && activeTabRef.current !== 'lideres') {
      void ensureCategoryStats(modalCatId, true);
    }
  }, [refreshVersion, ensureCategoryStats]);

  // Lazily fetch public_stats ONLY when user opens Líderes tab (never on initial portal load)
  useEffect(() => {
    if (activeTab === 'lideres' && activeCategoria) {
      void ensureCategoryStats(activeCategoria.id, false);
    }
  }, [activeTab, activeCategoria, ensureCategoryStats]);

  const handleOpenMatchDetail = useCallback(
    (partido: Partido) => {
      setSelectedMatchForDetail(partido);
      void ensureCategoryStats(partido.categoria_id, false);
    },
    [ensureCategoryStats]
  );

  const zonasForCategoria = useMemo(() => {
    if (!activeCategoria) return [];
    return data.zonas.filter((z) => z.categoria_id === activeCategoria.id);
  }, [data.zonas, activeCategoria]);

  const inscripcionesForCategoria = useMemo(() => {
    if (!activeCategoria) return [];
    return data.inscripciones.filter((i) => i.categoria_id === activeCategoria.id);
  }, [data.inscripciones, activeCategoria]);

  const partidosForCategoria = useMemo(() => {
    if (!activeCategoria) return [];
    return data.partidos.filter((p) => p.categoria_id === activeCategoria.id);
  }, [data.partidos, activeCategoria]);

  const previewPlantelesForCategoria = useMemo(() => {
    if (!isPreviewMode || !activeCategoria) return undefined;
    return data.planteles.filter((p) => p.categoria_id === activeCategoria.id);
  }, [isPreviewMode, data.planteles, activeCategoria]);

  const activeCategoryStats: PublicStatsDoc | null = useMemo(() => {
    if (!activeCategoria) return null;
    if (isPreviewMode) {
      return previewStatsByCategory?.[activeCategoria.id] ?? null;
    }
    return statsCache[activeCategoria.id] ?? null;
  }, [activeCategoria, isPreviewMode, previewStatsByCategory, statsCache]);

  const modalStatsDoc: PublicStatsDoc | null = useMemo(() => {
    if (!selectedMatchForDetail) return null;
    if (isPreviewMode) {
      return previewStatsByCategory?.[selectedMatchForDetail.categoria_id] ?? null;
    }
    return statsCache[selectedMatchForDetail.categoria_id] ?? null;
  }, [selectedMatchForDetail, isPreviewMode, previewStatsByCategory, statsCache]);

  const handleSelectTorneo = (torneoId: string) => {
    setSelectedTorneoId(torneoId);
    setSelectedCategoriaId('');
    setSelectedTeamInscripcionId(null);
    setSelectedMatchForDetail(null);
    onSelectTorneo(torneoId);
  };

  const handleSelectCategoria = (categoriaId: string) => {
    setSelectedCategoriaId(categoriaId);
    setSelectedTeamInscripcionId(null);
    setSelectedMatchForDetail(null);
  };

  const handleSwitchTab = (tab: PublicTab) => {
    setActiveTab(tab);
    setSelectedTeamInscripcionId(null);
  };

  const updatedLabel = useMemo(
    () => formatUpdatedTimestamp(data.actualizado_en),
    [data.actualizado_en]
  );

  const navItems: Array<{ id: PublicTab; label: string; icon: React.ReactNode }> = [
    { id: 'fixture', label: 'Fixture', icon: <CalendarDays className="w-5 h-5" /> },
    { id: 'posiciones', label: 'Posiciones', icon: <Trophy className="w-5 h-5" /> },
    { id: 'playoffs', label: 'Playoffs', icon: <GitBranch className="w-5 h-5" /> },
    { id: 'lideres', label: 'Líderes', icon: <Medal className="w-5 h-5" /> },
    { id: 'equipos', label: 'Equipos', icon: <Users className="w-5 h-5" /> },
  ];

  const modalCategoria = selectedMatchForDetail
    ? categoriasForTorneo.find((c) => c.id === selectedMatchForDetail.categoria_id)
    : undefined;

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col"
      style={themeCssVars as React.CSSProperties}
    >
      {/* Sticky Top Bar styled with tournament primary color + WCAG AA contrast foreground */}
      <header
        className="sticky top-0 z-30 h-14 md:h-16 shadow-xs"
        style={{
          backgroundColor: 'var(--color-primario)',
          color: 'var(--color-primario-fg)',
        }}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark (uses tournament logo & name when active) */}
          <button
            type="button"
            onClick={() => handleSwitchTab('fixture')}
            className="flex items-center gap-2 font-display text-xl sm:text-2xl font-bold tracking-tight whitespace-nowrap shrink-0 max-w-[230px] sm:max-w-[320px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-lg"
          >
            {safeLogoUrl && !logoFailed ? (
              <img
                src={safeLogoUrl}
                alt={activeTorneo?.nombre ?? 'Logo del torneo'}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-7 h-7 rounded-lg object-cover bg-white/15 shrink-0"
              />
            ) : (
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center text-sm font-bold shrink-0"
                style={{
                  backgroundColor: 'var(--color-acento)',
                  color: 'var(--color-acento-fg)',
                }}
                aria-hidden="true"
              >
                {headerInitials}
              </span>
            )}
            <span className="truncate">{activeTorneo?.nombre ?? 'LigaBase'}</span>
          </button>

          {/* Zone 2: Clean typographic desktop navigation */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-semibold"
            aria-label="Navegación principal"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id && !selectedTeamInscripcionId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchTab(item.id)}
                  style={
                    active
                      ? { borderColor: 'var(--color-acento)' }
                      : { borderColor: 'transparent' }
                  }
                  className={`py-5 border-b-[3px] transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                    active ? 'opacity-100' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Discrete Management Access */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={isDelegate ? onEnterDelegate : onEnterAdmin}
              aria-label={
                isAdmin
                  ? 'Ir al Panel de Administración'
                  : isDelegate
                    ? 'Ir al Portal de Delegado'
                    : 'Acceso de Gestión (Admin / Delegados)'
              }
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl hover:bg-black/15 transition-colors inline-flex items-center justify-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {isAdmin ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span className="hidden sm:inline">Panel Admin</span>
                </>
              ) : isDelegate ? (
                <>
                  <Users className="w-4 h-4" />
                  <span className="hidden sm:inline">Mi Equipo</span>
                </>
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Preview Mode Notice */}
      {isPreviewMode && (
        <div className="bg-slate-900 text-white text-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span>
              Vista previa con datos de prueba (SEED_DATA). Iniciá sesión en Admin para guardarlos en la base de datos.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onEnterAdmin}
                className="font-semibold underline underline-offset-2 whitespace-nowrap text-amber-300 hover:text-amber-200"
              >
                Abrir Admin
              </button>
              <button
                type="button"
                onClick={onExitPreview}
                className="text-slate-300 hover:text-white whitespace-nowrap"
              >
                Salir de vista previa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Tournament Hero Banner (gracefully hidden if URL missing or fails to load) */}
      {activeTorneo && safeBannerUrl && !bannerFailed && (
        <div className="relative h-32 sm:h-44 w-full overflow-hidden bg-slate-900">
          <img
            src={safeBannerUrl}
            alt={`Banner de ${activeTorneo.nombre}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-slate-950/15 flex items-end">
            <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pb-4 text-white">
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                {TORNEO_ESTADO_LABEL[activeTorneo.estado]} · {activeTorneo.fecha_inicio} al{' '}
                {activeTorneo.fecha_fin}
              </div>
              <div className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                {activeTorneo.nombre}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tournament & Category Selector Bar */}
      {activeTorneo && (
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
            <div className="grid grid-cols-2 gap-2 sm:gap-3 w-full lg:w-auto lg:min-w-[480px]">
              <div>
                <label
                  htmlFor="public-torneo-select"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Torneo
                </label>
                <select
                  id="public-torneo-select"
                  value={selectorTorneoValue}
                  onChange={(e) => handleSelectTorneo(e.target.value)}
                  className="w-full min-h-[44px] pl-3 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900 truncate focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
                >
                  {torneoOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre} ({TORNEO_ESTADO_LABEL[t.estado]})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="public-categoria-select"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Categoría
                </label>
                <select
                  id="public-categoria-select"
                  value={activeCategoria?.id ?? ''}
                  onChange={(e) => handleSelectCategoria(e.target.value)}
                  disabled={categoriasForTorneo.length === 0 || loadingTorneo}
                  className="w-full min-h-[44px] pl-3 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900 truncate focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white disabled:opacity-50"
                >
                  {categoriasForTorneo.length === 0 ? (
                    <option value="">Sin categorías</option>
                  ) : (
                    categoriasForTorneo.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-x-3 gap-y-2 text-xs text-slate-500 tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-700">
                  {TORNEO_ESTADO_LABEL[activeTorneo.estado]}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Puntos {activeTorneo.pts_victoria}-{activeTorneo.pts_derrota}-{activeTorneo.pts_wo}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {inscripcionesForCategoria.filter((i) => i.estado === 'aprobado').length} equipos
                </span>
                <span aria-hidden="true">·</span>
                <span>{partidosForCategoria.length} partidos</span>
              </div>

              {!isPreviewMode && (
                <div className="flex items-center gap-2">
                  {updatedLabel && (
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      Actualizado {updatedLabel}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onForceRefresh(activeTorneo.id)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
        {loading || loadingTorneo ? (
          <div className="space-y-4" aria-busy="true" aria-label="Cargando torneo">
            <div className="h-10 w-56 bg-slate-200/80 rounded-xl animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-36 bg-white border border-slate-200 rounded-2xl animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="max-w-lg mx-auto bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
            <h2 className="text-xl font-bold text-slate-900">Error de conexión</h2>
            <p className="text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold min-h-[44px]"
              style={{
                backgroundColor: 'var(--color-primario)',
                color: 'var(--color-primario-fg)',
              }}
            >
              Reintentar
            </button>
          </div>
        ) : !activeTorneo ? (
          <div className="max-w-xl mx-auto my-8 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center mx-auto">
              <Trophy className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
                Todavía no hay torneos cargados
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ingresá al Panel de Administración para crear el primer torneo o cargar los datos de prueba del Torneo de Verano 2027 en un clic.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onEnterAdmin}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 min-h-[44px] inline-flex items-center justify-center gap-2"
                style={{
                  backgroundColor: 'var(--color-primario)',
                  color: 'var(--color-primario-fg)',
                }}
              >
                <Lock className="w-4 h-4" />
                Ingresar al Panel Admin
              </button>
              <button
                type="button"
                onClick={onEnablePreview}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors min-h-[44px] inline-flex items-center justify-center gap-2"
              >
                <Eye className="w-4 h-4" />
                Ver Vista Previa (SEED_DATA)
              </button>
            </div>
          </div>
        ) : !activeCategoria ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
            <h2 className="text-xl font-bold text-slate-900">{activeTorneo.nombre}</h2>
            <p className="text-sm text-slate-500">
              Este torneo todavía no tiene categorías configuradas.
            </p>
          </div>
        ) : selectedTeamInscripcionId ? (
          <TeamProfileView
            torneo={activeTorneo}
            copasPlayoff={activeCategoria.copas_playoff}
            inscripcionId={selectedTeamInscripcionId}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            zonas={zonasForCategoria}
            partidos={partidosForCategoria}
            isPreviewMode={isPreviewMode}
            previewPlanteles={previewPlantelesForCategoria}
            cachedRoster={rosterCache[selectedTeamInscripcionId]}
            onRosterLoaded={handleRosterLoaded}
            refreshVersion={refreshVersion}
            onBack={() => setSelectedTeamInscripcionId(null)}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
            onOpenMatchDetail={handleOpenMatchDetail}
          />
        ) : activeTab === 'fixture' ? (
          <FixtureView
            key={activeCategoria.id}
            categoria={activeCategoria}
            categorias={categoriasForTorneo}
            partidos={partidosForCategoria}
            allTorneoPartidos={allTorneoPartidos}
            inscripciones={inscripcionesForCategoria}
            allTorneoInscripciones={allTorneoInscripciones}
            equipos={data.equipos}
            zonas={zonasForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
            onOpenMatchDetail={handleOpenMatchDetail}
          />
        ) : activeTab === 'posiciones' ? (
          <StandingsView
            key={activeCategoria.id}
            torneo={activeTorneo}
            categoriaId={activeCategoria.id}
            zonas={zonasForCategoria}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            partidos={partidosForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        ) : activeTab === 'playoffs' ? (
          <PlayoffsView
            key={activeCategoria.id}
            categoria={activeCategoria}
            partidos={partidosForCategoria}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
            onOpenMatchDetail={handleOpenMatchDetail}
          />
        ) : activeTab === 'lideres' ? (
          <LeadersView
            key={activeCategoria.id}
            categoriaId={activeCategoria.id}
            categoriaNombre={activeCategoria.nombre}
            publicStats={activeCategoryStats}
            loading={!isPreviewMode && loadingStatsCatId === activeCategoria.id}
            error={statsErrorByCat[activeCategoria.id] ?? null}
            onRetry={() => void ensureCategoryStats(activeCategoria.id, true)}
            equipos={data.equipos}
            inscripciones={inscripcionesForCategoria}
            partidos={partidosForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        ) : (
          <TeamsView
            key={activeCategoria.id}
            torneo={activeTorneo}
            categoriaId={activeCategoria.id}
            zonas={zonasForCategoria}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            partidos={partidosForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        )}
      </main>

      {/* Finished Match Boxscore Modal */}
      {selectedMatchForDetail && (
        <MatchDetailModal
          partido={selectedMatchForDetail}
          copasPlayoff={modalCategoria?.copas_playoff}
          inscripciones={allTorneoInscripciones}
          equipos={data.equipos}
          matchStats={modalStatsDoc?.partidos[selectedMatchForDetail.id] ?? []}
          loadingStats={
            !isPreviewMode && loadingStatsCatId === selectedMatchForDetail.categoria_id
          }
          statsError={statsErrorByCat[selectedMatchForDetail.categoria_id] ?? null}
          onRetryStats={() => void ensureCategoryStats(selectedMatchForDetail.categoria_id, true)}
          onClose={() => setSelectedMatchForDetail(null)}
        />
      )}

      {/* Fixed Bottom Navigation Bar (Mobile Only, 64px height) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        aria-label="Navegación móvil"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const active = activeTab === item.id && !selectedTeamInscripcionId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSwitchTab(item.id)}
                style={active ? { color: 'var(--color-primario)' } : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900 ${
                  active ? 'font-bold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold tracking-tight leading-none truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
