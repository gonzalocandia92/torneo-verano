import React, { useMemo, useState } from 'react';
import { Medal } from 'lucide-react';
import type {
  Equipo,
  InscripcionEquipo,
  LeaderMode,
  LeaderStatKey,
  Partido,
  PublicStatsDoc,
} from '../../domain/types';
import {
  LEADER_STAT_CONFIG,
  LEADER_STAT_KEYS,
  calculateLeadersLeaderboard,
} from '../../domain/scorers';
import { TeamAvatar } from '../shared/TeamAvatar';

interface ScorersViewProps {
  categoriaId: string;
  categoriaNombre: string;
  publicStats: PublicStatsDoc | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
  onSelectTeam: (inscripcionId: string) => void;
}

export const ScorersView: React.FC<ScorersViewProps> = ({
  categoriaId,
  categoriaNombre,
  publicStats,
  loading,
  error,
  onRetry,
  equipos,
  inscripciones,
  partidos,
  onSelectTeam,
}) => {
  const [activeStat, setActiveStat] = useState<LeaderStatKey>('puntos');
  const [activeMode, setActiveMode] = useState<LeaderMode>('total');
  const [selectedEquipoId, setSelectedEquipoId] = useState<string>('all');

  const partidosStats = useMemo(() => publicStats?.partidos ?? {}, [publicStats]);
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const teamOptions = useMemo(() => {
    return inscripciones
      .filter((i) => i.estado === 'aprobado')
      .map((i) => equipoMap.get(i.equipo_id))
      .filter((e): e is Equipo => Boolean(e))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [inscripciones, equipoMap]);

  const allLeaders = useMemo(
    () =>
      calculateLeadersLeaderboard({
        partidosStats,
        equipos,
        inscripciones,
        partidos,
        categoriaId,
        statKey: activeStat,
        mode: activeMode,
      }),
    [partidosStats, equipos, inscripciones, partidos, categoriaId, activeStat, activeMode]
  );

  const visibleLeaders = useMemo(() => {
    if (selectedEquipoId === 'all') return allLeaders;
    return allLeaders.filter((row) => row.equipo_id === selectedEquipoId);
  }, [allLeaders, selectedEquipoId]);

  const statMeta = LEADER_STAT_CONFIG[activeStat];

  return (
    <section className="space-y-5" aria-label="Tabla de Líderes">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Líderes · {categoriaNombre}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ranking individual de {statMeta.label.toLowerCase()} sobre partidos finalizados con planilla cargada.
          </p>
        </div>

        {/* Mode Toggle (Total | Promedio) + Team Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200"
            role="group"
            aria-label="Modo de ranking"
          >
            {(['total', 'promedio'] as const).map((mode) => {
              const active = activeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setActiveMode(mode)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--color-secundario)',
                          color: 'var(--color-secundario-fg)',
                        }
                      : undefined
                  }
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active ? '' : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {mode === 'total' ? 'Total' : 'Promedio'}
                </button>
              );
            })}
          </div>

          {teamOptions.length > 0 && (
            <div className="w-full sm:w-56 shrink-0">
              <label htmlFor="leaders-team-filter" className="sr-only">
                Filtrar líderes por equipo
              </label>
              <select
                id="leaders-team-filter"
                value={selectedEquipoId}
                onChange={(e) => setSelectedEquipoId(e.target.value)}
                className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="all">Todos los equipos</option>
                {teamOptions.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 6-Stat Selector Bar */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Rubro estadístico"
      >
        {LEADER_STAT_KEYS.map((statKey) => {
          const meta = LEADER_STAT_CONFIG[statKey];
          const active = activeStat === statKey;
          return (
            <button
              key={statKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveStat(statKey)}
              style={
                active
                  ? {
                      backgroundColor: 'var(--color-primario)',
                      color: 'var(--color-primario-fg)',
                    }
                  : undefined
              }
              className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-950'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
          aria-busy="true"
          aria-label="Cargando líderes"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-11 bg-slate-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="bg-white border border-red-200 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-slate-700 font-medium">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-xl text-sm font-semibold min-h-[44px]"
            style={{
              backgroundColor: 'var(--color-primario)',
              color: 'var(--color-primario-fg)',
            }}
          >
            Reintentar
          </button>
        </div>
      ) : visibleLeaders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2.5">
          <Medal className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">
            {allLeaders.length === 0
              ? `Todavía no hay estadísticas de ${statMeta.label.toLowerCase()} cargadas`
              : 'Sin registros para este equipo'}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {allLeaders.length === 0
              ? `Cuando la administración cargue las estadísticas individuales de los partidos finalizados de ${categoriaNombre}, el ranking aparecerá aquí automáticamente.`
              : 'Probá seleccionando otro equipo o viendo el ranking general de la categoría.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--color-secundario)',
                    color: 'var(--color-secundario-fg)',
                  }}
                >
                  <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                  <th className="py-3 px-2">Jugador</th>
                  <th className="py-3 px-2">Equipo</th>
                  <th className="py-3 px-2 text-right w-14">PJ</th>
                  <th className="py-3 px-2 text-right w-20">{statMeta.shortLabel}</th>
                  <th className="py-3 pl-2 pr-4 text-right w-20">PROM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleLeaders.map((row) => {
                  const isLeader = row.posicion === 1;
                  const isNegativeTotal = row.total < 0;
                  const isNegativeAvg = row.promedio < 0;
                  return (
                    <tr
                      key={row.jugador_id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isLeader ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 text-center font-mono text-xs font-bold tabular-nums">
                        <span
                          style={
                            row.posicion === 1
                              ? {
                                  backgroundColor: 'var(--color-acento)',
                                  color: 'var(--color-acento-fg)',
                                }
                              : undefined
                          }
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md ${
                            row.posicion === 1
                              ? ''
                              : row.posicion === 2
                                ? 'bg-slate-800 text-white'
                                : row.posicion === 3
                                  ? 'bg-slate-200 text-slate-900'
                                  : 'text-slate-500'
                          }`}
                        >
                          {row.posicion}
                        </span>
                      </td>

                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {row.dorsal !== null && (
                            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                              #{row.dorsal}
                            </span>
                          )}
                          <span className="font-semibold text-slate-900 leading-snug">
                            {row.nombre_completo}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-2">
                        <button
                          type="button"
                          onClick={() => row.inscripcion_id && onSelectTeam(row.inscripcion_id)}
                          disabled={!row.inscripcion_id}
                          className="inline-flex items-center gap-2 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-lg py-0.5"
                        >
                          <TeamAvatar
                            nombre={row.equipo_nombre}
                            nombreCorto={row.equipo_nombre_corto}
                            colorPrimario={row.equipo_color}
                            escudoUrl={row.equipo_escudo_url}
                            size="sm"
                          />
                          <span className="text-xs sm:text-sm font-medium text-slate-700 group-hover:underline transition-colors truncate max-w-[110px] sm:max-w-[200px]">
                            <span className="sm:hidden">{row.equipo_nombre_corto}</span>
                            <span className="hidden sm:inline">{row.equipo_nombre}</span>
                          </span>
                        </button>
                      </td>

                      <td className="py-3 px-2 text-right font-mono text-xs sm:text-sm text-slate-600 tabular-nums">
                        {row.pj}
                      </td>

                      <td
                        className={`py-3 px-2 text-right tabular-nums ${
                          activeMode === 'total'
                            ? 'font-display text-xl font-bold'
                            : 'font-mono text-xs sm:text-sm font-semibold text-slate-700'
                        } ${isNegativeTotal ? 'text-red-700' : activeMode === 'total' ? 'text-slate-950' : ''}`}
                      >
                        {row.total}
                      </td>

                      <td
                        className={`py-3 pl-2 pr-4 text-right tabular-nums ${
                          activeMode === 'promedio'
                            ? 'font-display text-xl font-bold'
                            : 'font-mono text-xs sm:text-sm font-semibold text-slate-700'
                        } ${isNegativeAvg ? 'text-red-700' : activeMode === 'promedio' ? 'text-slate-950' : ''}`}
                      >
                        {row.promedio.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

export const LeadersView = ScorersView;
