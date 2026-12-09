import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import type { PlantelJugador, PublicTournamentSnapshot } from '../../domain/types';
import { selectDefaultTournament } from '../../domain/validation';
import { TORNEO_ESTADO_LABEL } from '../shared/Badges';
import { FixtureView } from './FixtureView';
import { StandingsView } from './StandingsView';
import { PlayoffsView } from './PlayoffsView';
import { ScorersView } from './ScorersView';
import { TeamsView } from './TeamsView';
import { TeamProfileView } from './TeamProfileView';

export type PublicTab = 'fixture' | 'posiciones' | 'playoffs' | 'goleadores' | 'equipos';

interface PublicPortalProps {
  data: PublicTournamentSnapshot;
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
  const [rosterCache, setRosterCache] = useState<Record<string, PlantelJugador[]>>({});

  // Clear in-memory roster cache whenever the user triggers a manual refresh.
  useEffect(() => {
    setRosterCache({});
  }, [refreshVersion]);

  const handleRosterLoaded = useCallback((inscripcionId: string, rows: PlantelJugador[]) => {
    setRosterCache((prev) => ({ ...prev, [inscripcionId]: rows }));
  }, []);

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

  const selectorTorneoValue = selectedTorneoId || activeTorneo?.id || '';

  const categoriasForTorneo = useMemo(() => {
    if (!activeTorneo) return [];
    return data.categorias.filter((c) => c.torneo_id === activeTorneo.id);
  }, [data.categorias, activeTorneo]);

  const activeCategoria = useMemo(() => {
    if (selectedCategoriaId) {
      const found = categoriasForTorneo.find((c) => c.id === selectedCategoriaId);
      if (found) return found;
    }
    return categoriasForTorneo[0] ?? null;
  }, [categoriasForTorneo, selectedCategoriaId]);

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

  const handleSelectTorneo = (torneoId: string) => {
    setSelectedTorneoId(torneoId);
    setSelectedCategoriaId('');
    setSelectedTeamInscripcionId(null);
    onSelectTorneo(torneoId);
  };

  const handleSelectCategoria = (categoriaId: string) => {
    setSelectedCategoriaId(categoriaId);
    setSelectedTeamInscripcionId(null);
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
    { id: 'goleadores', label: 'Goleadores', icon: <Medal className="w-5 h-5" /> },
    { id: 'equipos', label: 'Equipos', icon: <Users className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Sticky Top Bar: 3-zone contract on desktop, compact 56px on mobile */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSwitchTab('fixture')}
            className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg"
          >
            <span
              className="w-7 h-7 rounded-lg bg-orange-600 text-white flex items-center justify-center text-sm font-bold"
              aria-hidden="true"
            >
              LB
            </span>
            <span>LigaBase</span>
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
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 ${
                    active
                      ? 'border-orange-600 text-slate-950'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Discrete Management Access icon/button per DESIGN_SYSTEM.md §4 */}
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
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl text-slate-500 hover:text-slate-950 hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"
            >
              {isAdmin ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-orange-600" />
                  <span className="hidden sm:inline text-slate-900">Panel Admin</span>
                </>
              ) : isDelegate ? (
                <>
                  <Users className="w-4 h-4 text-orange-600" />
                  <span className="hidden sm:inline text-slate-900">Mi Equipo</span>
                </>
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Preview Mode Notice (only when user explicitly activates local preview on empty DB) */}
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
                className="font-semibold text-orange-400 hover:text-orange-300 underline underline-offset-2 whitespace-nowrap"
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

      {/* Tournament & Category Selector Bar (scrollable, non-sticky to respect 15% mobile cap) */}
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
                  className="w-full min-h-[44px] pl-3 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900 truncate focus:outline-none focus:ring-2 focus:ring-orange-600 focus:bg-white"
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
                  className="w-full min-h-[44px] pl-3 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900 truncate focus:outline-none focus:ring-2 focus:ring-orange-600 focus:bg-white disabled:opacity-50"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"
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
              className="px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 min-h-[44px]"
            >
              Reintentar
            </button>
          </div>
        ) : !activeTorneo ? (
          <div className="max-w-xl mx-auto my-8 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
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
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition-colors min-h-[44px] inline-flex items-center justify-center gap-2"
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
          />
        ) : activeTab === 'fixture' ? (
          <FixtureView
            partidos={partidosForCategoria}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            zonas={zonasForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        ) : activeTab === 'posiciones' ? (
          <StandingsView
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
            categoriaNombre={activeCategoria.nombre}
            partidos={partidosForCategoria}
            inscripciones={inscripcionesForCategoria}
            equipos={data.equipos}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        ) : activeTab === 'goleadores' ? (
          <ScorersView
            categoriaId={activeCategoria.id}
            categoriaNombre={activeCategoria.nombre}
            isPreviewMode={isPreviewMode}
            refreshVersion={refreshVersion}
            equipos={data.equipos}
            inscripciones={inscripcionesForCategoria}
            partidos={partidosForCategoria}
            onSelectTeam={(id) => setSelectedTeamInscripcionId(id)}
          />
        ) : (
          <TeamsView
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
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-600 ${
                  active ? 'text-orange-600' : 'text-slate-500 hover:text-slate-800'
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
