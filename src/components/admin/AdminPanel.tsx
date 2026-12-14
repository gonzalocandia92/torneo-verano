import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Database,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { PublicTournamentSnapshot } from '../../domain/types';
import { useAuth } from '../../context/AuthContext';
import {
  rebuildPublicSnapshots,
  rebuildPublicStatsOnly,
  resetDevDataWithSeed,
  seedDatabaseFromSpec,
} from '../../services/tournamentService';
import { AdminTorneosSection } from './AdminTorneosSection';
import { AdminEquiposPlantelesSection } from './AdminEquiposPlantelesSection';
import { AdminFixtureSection } from './AdminFixtureSection';
import { AdminDelegadosSection } from './AdminDelegadosSection';

type AdminSection = 'resumen' | 'torneos' | 'equipos' | 'delegados' | 'fixture';

interface AdminPanelProps {
  data: PublicTournamentSnapshot;
  missingPublicDocs: string[];
  onPatchSnapshot: (
    updater: (prev: PublicTournamentSnapshot) => PublicTournamentSnapshot
  ) => void;
  onRefreshPublic: () => Promise<void>;
  onExitToPublic: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  data,
  missingPublicDocs,
  onPatchSnapshot,
  onRefreshPublic,
  onExitToPublic,
}) => {
  const { user, logout } = useAuth();
  const [section, setSection] = useState<AdminSection>('resumen');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildingStats, setRebuildingStats] = useState(false);
  const [rebuildMessage, setRebuildMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [showResetBox, setShowResetBox] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetProgress, setResetProgress] = useState<string>('');
  const [resetMessage, setResetMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const handleLoadSeedData = async () => {
    setSeeding(true);
    setSeedMessage(null);
    try {
      const summary = await seedDatabaseFromSpec();
      await onRefreshPublic();
      setSeedMessage({
        type: 'ok',
        text: `Datos de prueba cargados en Firestore: ${summary.torneos} torneo, ${summary.equipos} equipos, ${summary.jugadores} jugadores por DNI y ${summary.partidos} partidos (documentos públicos regenerados).`,
      });
    } catch (err) {
      setSeedMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron cargar los datos de prueba.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleRebuildPublicSnapshots = async () => {
    setRebuilding(true);
    setRebuildMessage(null);
    try {
      const res = await rebuildPublicSnapshots();
      await onRefreshPublic();
      setRebuildMessage({
        type: 'ok',
        text: `Datos públicos reconstruidos: ${res.torneos} ${res.torneos === 1 ? 'torneo' : 'torneos'}, ${res.equipos} equipos y ${res.statsDocs} ${res.statsDocs === 1 ? 'categoría' : 'categorías'} de goleadores.`,
      });
    } catch (err) {
      setRebuildMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'No se pudieron reconstruir los datos públicos.',
      });
    } finally {
      setRebuilding(false);
    }
  };

  const handleRebuildPublicStatsOnly = async () => {
    setRebuildingStats(true);
    setRebuildMessage(null);
    try {
      const res = await rebuildPublicStatsOnly();
      setRebuildMessage({
        type: 'ok',
        text: `Estadísticas públicas reconstruidas: ${res.statsDocs} ${res.statsDocs === 1 ? 'categoría' : 'categorías'} actualizadas en public_stats.`,
      });
    } catch (err) {
      setRebuildMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudieron reconstruir las estadísticas públicas.',
      });
    } finally {
      setRebuildingStats(false);
    }
  };

  const handleResetDevData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetConfirmText.trim() !== 'REINICIAR') return;
    setResetting(true);
    setResetMessage(null);
    setResetProgress('Iniciando reinicio...');
    try {
      const res = await resetDevDataWithSeed((msg) => setResetProgress(msg));
      await onRefreshPublic();
      setResetConfirmText('');
      setShowResetBox(false);
      setResetProgress('');
      setResetMessage({
        type: 'ok',
        text: `Reinicio completado: se borraron ${res.deletedDocs} documentos, se recargó el seed (${res.torneos} torneo, ${res.equipos} equipos, ${res.jugadores} jugadores, ${res.partidos} partidos) y se regeneraron los datos públicos.`,
      });
    } catch (err) {
      setResetMessage({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'No se pudo completar el reinicio de datos.',
      });
    } finally {
      setResetting(false);
      setResetProgress('');
    }
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
    { id: 'resumen', label: 'Resumen y Seed', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'torneos', label: 'Torneos y Zonas', icon: <Trophy className="w-4 h-4" /> },
    { id: 'equipos', label: 'Equipos y Planteles', icon: <Users className="w-4 h-4" /> },
    { id: 'delegados', label: 'Delegados', icon: <Shield className="w-4 h-4" /> },
    { id: 'fixture', label: 'Fixture y Resultados', icon: <CalendarDays className="w-4 h-4" /> },
  ];

  const selectSection = (next: AdminSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const busyAny = seeding || rebuilding || rebuildingStats || resetting;
  const hasMissingPublicDocs = missingPublicDocs.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menú de administración"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-slate-700"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-xl font-bold text-slate-950">LigaBase Admin</span>
        </div>

        <button
          type="button"
          onClick={onExitToPublic}
          className="text-xs font-semibold text-orange-600 inline-flex items-center gap-1 min-h-[44px] px-2"
        >
          Portal Público
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex">
          <div className="w-72 bg-white h-full p-5 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="font-display text-2xl font-bold text-slate-950">
                  LigaBase Admin
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="p-2 text-slate-500 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1" aria-label="Secciones de administración">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold transition-colors ${
                      section === item.id
                        ? 'bg-orange-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="text-xs text-slate-500 truncate px-2">{user?.email}</div>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="w-4 h-4" />
                Cerrar sesión
              </button>
            </div>
          </div>
          <button
            type="button"
            className="flex-1"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Cerrar fondo de menú"
          />
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 p-5 justify-between sticky top-0 h-screen">
        <div className="space-y-8">
          <div className="flex items-center gap-2.5 px-2">
            <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center font-display font-bold">
              LB
            </span>
            <div>
              <div className="font-display text-2xl font-bold text-slate-950 leading-none">
                LigaBase
              </div>
              <div className="text-[11px] text-slate-500 font-medium">Administración</div>
            </div>
          </div>

          <nav className="space-y-1.5" aria-label="Menú lateral de administración">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors min-h-[44px] ${
                  section === item.id
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2">
          <button
            type="button"
            onClick={onExitToPublic}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition-colors min-h-[42px]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ver Portal Público
          </button>
          <div className="text-[11px] text-slate-500 truncate px-2 pt-1">{user?.email}</div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
        {hasMissingPublicDocs && (
          <div
            role="alert"
            className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-bold text-amber-950">Faltan datos públicos</div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  No se encontraron los documentos públicos requeridos (
                  <code className="font-mono">{missingPublicDocs.join(', ')}</code>). El guardado
                  de cambios está bloqueado hasta reconstruirlos para evitar sobrescribir datos
                  parciales.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRebuildPublicSnapshots()}
              disabled={busyAny}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-50 transition-colors min-h-[42px] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Reconstruyendo...' : 'Reconstruir ahora'}
            </button>
          </div>
        )}

        {section === 'resumen' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
                Panel de Administración
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Gestión centralizada multi-torneo, delegados por club, planteles y resultados.
              </p>
            </div>

            {/* KPIs (computed strictly from compact public snapshots, 0 extra reads) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Torneos</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.torneos.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Categorías</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.categorias.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Equipos Globales</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.equipos.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Partidos</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.partidos.length}
                </div>
              </div>
            </div>

            {/* SEED_DATA Loader Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                    Datos de Prueba (SEED_DATA)
                  </h2>
                  <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
                    Cargá en Firestore el <strong>Torneo de Verano 2027</strong> (Torneo Masculino con Zona A y Zona B con triple empate + Torneo Femenino), 12 equipos con descripciones, 11 jugadores por DNI con marcas <strong className="text-amber-700">CONF</strong>, partidos regulares, próximos partidos, cruces de Copa de Oro y Copa de Plata, estadísticas completas de 6 columnas y documentos públicos. Operación idempotente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLoadSeedData()}
                  disabled={busyAny}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 transition-colors min-h-[48px] whitespace-nowrap shrink-0"
                >
                  <Database className="w-4 h-4" />
                  {seeding ? 'Cargando datos...' : 'Cargar Datos de Prueba'}
                </button>
              </div>

              {seedMessage && (
                <div
                  role={seedMessage.type === 'err' ? 'alert' : 'status'}
                  className={`px-4 py-3 rounded-xl text-sm font-medium border ${
                    seedMessage.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {seedMessage.text}
                </div>
              )}
            </div>

            {/* Public Snapshots Maintenance & Dev Reset */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Rebuild Public Data */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-slate-950 tracking-tight">
                    Sincronización del Portal Público
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Los documentos públicos (<code>public_snapshots</code> y <code>public_stats</code>) se actualizan automáticamente en cada guardado. Usá esta acción de recuperación solo si necesitás regenerarlos desde las colecciones base.
                  </p>
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRebuildPublicSnapshots()}
                      disabled={busyAny}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap"
                    >
                      <RefreshCw className={`w-4 h-4 ${rebuilding ? 'animate-spin' : ''}`} />
                      {rebuilding ? 'Reconstruyendo...' : 'Reconstruir datos públicos'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRebuildPublicStatsOnly()}
                      disabled={busyAny}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap"
                    >
                      <RefreshCw className={`w-4 h-4 ${rebuildingStats ? 'animate-spin' : ''}`} />
                      {rebuildingStats
                        ? 'Reconstruyendo...'
                        : 'Reconstruir estadísticas públicas'}
                    </button>
                  </div>

                  {rebuildMessage && (
                    <div
                      role={rebuildMessage.type === 'err' ? 'alert' : 'status'}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                        rebuildMessage.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {rebuildMessage.text}
                    </div>
                  )}
                </div>
              </div>

              {/* Dev-only Reset Data */}
              <div className="bg-white border border-red-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-red-700">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <h2 className="text-lg font-bold tracking-tight">
                      Reiniciar datos de prueba
                    </h2>
                  </div>
                  <p className="text-xs font-semibold text-red-700">
                    Solo para desarrollo. Borra todos los datos del torneo.
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Elimina en lotes de hasta 500 operaciones los torneos, categorías, zonas, equipos, inscripciones, planteles, padrón, partidos, estadísticas y documentos públicos, y vuelve a cargar el Seed. No borra usuarios, configuración del sistema ni invitaciones de delegados.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Nota: el reinicio lee los documentos para poder borrarlos; no lo ejecutes repetidamente para cuidar la cuota diaria.
                  </p>
                </div>

                <div className="space-y-3">
                  {!showResetBox ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowResetBox(true);
                        setResetConfirmText('');
                        setResetMessage(null);
                      }}
                      disabled={busyAny}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 bg-red-50 text-red-800 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Reiniciar datos de prueba
                    </button>
                  ) : (
                    <form onSubmit={handleResetDevData} className="space-y-2.5 p-3.5 rounded-xl bg-red-50/70 border border-red-200">
                      <label
                        htmlFor="admin-reset-confirm"
                        className="block text-xs font-semibold text-red-900"
                      >
                        Escribí <code className="font-mono font-bold">REINICIAR</code> para confirmar el borrado total:
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="admin-reset-confirm"
                          type="text"
                          value={resetConfirmText}
                          onChange={(e) => setResetConfirmText(e.target.value)}
                          disabled={resetting}
                          placeholder="REINICIAR"
                          autoComplete="off"
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-red-200 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600"
                        />
                        <button
                          type="submit"
                          disabled={resetting || resetConfirmText.trim() !== 'REINICIAR'}
                          className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 min-h-[42px] whitespace-nowrap"
                        >
                          {resetting ? 'Reiniciando...' : 'Confirmar borrado'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowResetBox(false);
                            setResetConfirmText('');
                          }}
                          disabled={resetting}
                          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 min-h-[42px]"
                        >
                          Cancelar
                        </button>
                      </div>
                      {resetProgress && (
                        <p className="text-xs font-medium text-red-800" role="status">
                          {resetProgress}
                        </p>
                      )}
                    </form>
                  )}

                  {resetMessage && (
                    <div
                      role={resetMessage.type === 'err' ? 'alert' : 'status'}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                        resetMessage.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {resetMessage.text}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Navigation Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => selectSection('torneos')}
                className="text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-orange-500/60 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-950">Torneos y Zonas</div>
                <div className="text-xs text-slate-500">
                  Crear ediciones, categorías, zonas y fecha límite de listas.
                </div>
              </button>
              <button
                type="button"
                onClick={() => selectSection('equipos')}
                className="text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-orange-500/60 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-950">Equipos y Planteles</div>
                <div className="text-xs text-slate-500">
                  Buscar jugadores por DNI, asignar dorsales y marcar CONF.
                </div>
              </button>
              <button
                type="button"
                onClick={() => selectSection('delegados')}
                className="text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-orange-500/60 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-950">Delegados</div>
                <div className="text-xs text-slate-500">
                  Invitar delegados por correo, activar/desactivar y reasignar equipo.
                </div>
              </button>
              <button
                type="button"
                onClick={() => selectSection('fixture')}
                className="text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-orange-500/60 transition-colors space-y-1"
              >
                <div className="font-semibold text-slate-950">Fixture y Resultados</div>
                <div className="text-xs text-slate-500">
                  Cargar marcadores finales, W.O. y parciales por cuarto.
                </div>
              </button>
            </div>
          </div>
        )}

        {section === 'torneos' && (
          <AdminTorneosSection
            data={data}
            disabledWrites={hasMissingPublicDocs}
            onPatchSnapshot={onPatchSnapshot}
          />
        )}

        {section === 'equipos' && (
          <AdminEquiposPlantelesSection
            data={data}
            disabledWrites={hasMissingPublicDocs}
            onPatchSnapshot={onPatchSnapshot}
          />
        )}

        {section === 'delegados' && user && (
          <AdminDelegadosSection equipos={data.equipos} adminUid={user.uid} />
        )}

        {section === 'fixture' && (
          <AdminFixtureSection
            data={data}
            disabledWrites={hasMissingPublicDocs}
            onPatchSnapshot={onPatchSnapshot}
          />
        )}
      </main>
    </div>
  );
};
