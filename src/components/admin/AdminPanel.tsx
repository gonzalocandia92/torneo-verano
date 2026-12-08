import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Database,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { Jugador, PublicTournamentSnapshot } from '../../domain/types';
import { useAuth } from '../../context/AuthContext';
import {
  fetchAllJugadores,
  migrateLegacyDniRecords,
  seedDatabaseFromSpec,
} from '../../services/tournamentService';
import { AdminTorneosSection } from './AdminTorneosSection';
import { AdminEquiposPlantelesSection } from './AdminEquiposPlantelesSection';
import { AdminFixtureSection } from './AdminFixtureSection';
import { AdminDelegadosSection } from './AdminDelegadosSection';

type AdminSection = 'resumen' | 'torneos' | 'equipos' | 'delegados' | 'fixture';

interface AdminPanelProps {
  data: PublicTournamentSnapshot;
  onRefreshPublic: () => Promise<void>;
  onExitToPublic: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  data,
  onRefreshPublic,
  onExitToPublic,
}) => {
  const { user, logout } = useAuth();
  const [section, setSection] = useState<AdminSection>('resumen');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [jugadores, setJugadores] = useState<Jugador[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadAdminData = useCallback(async () => {
    try {
      const migrated = await migrateLegacyDniRecords();
      if (migrated > 0) {
        await onRefreshPublic();
      }
      const list = await fetchAllJugadores();
      setJugadores(list);
    } catch (err) {
      console.error('Error al cargar padrón de jugadores:', err);
    }
  }, [onRefreshPublic]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([onRefreshPublic(), loadAdminData()]);
  }, [onRefreshPublic, loadAdminData]);

  const handleLoadSeedData = async () => {
    setSeeding(true);
    setSeedMessage(null);
    try {
      const summary = await seedDatabaseFromSpec();
      await handleRefreshAll();
      setSeedMessage({
        type: 'ok',
        text: `Datos de prueba cargados en Firestore: ${summary.torneos} torneo, ${summary.equipos} equipos, ${summary.jugadores} jugadores por DNI y ${summary.partidos} partidos.`,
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

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Torneos</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.torneos.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Equipos Globales</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {data.equipos.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <div className="text-xs font-semibold text-slate-500">Jugadores (DNI)</div>
                <div className="font-display text-3xl font-bold text-slate-950 tabular-nums mt-1">
                  {jugadores.length}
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
                    Cargá en Firestore el <strong>Torneo de Verano 2027</strong> (Primera Masculino · Zona Única), los 4 equipos (Regatas, Hindú, Sarmiento y Villa San Martín), 9 jugadores por DNI con marcas <strong className="text-amber-700">CONF</strong> y los 4 partidos de Fecha 1 y Fecha 2. Operación idempotente: no duplica registros.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLoadSeedData()}
                  disabled={seeding}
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
          <AdminTorneosSection data={data} onRefresh={handleRefreshAll} />
        )}

        {section === 'equipos' && (
          <AdminEquiposPlantelesSection
            data={data}
            jugadores={jugadores}
            onRefresh={handleRefreshAll}
          />
        )}

        {section === 'delegados' && user && (
          <AdminDelegadosSection equipos={data.equipos} adminUid={user.uid} />
        )}

        {section === 'fixture' && (
          <AdminFixtureSection
            data={data}
            jugadores={jugadores}
            onRefresh={handleRefreshAll}
          />
        )}
      </main>
    </div>
  );
};
