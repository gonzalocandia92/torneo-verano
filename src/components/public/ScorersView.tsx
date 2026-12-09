import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Medal } from 'lucide-react';
import type {
  Equipo,
  InscripcionEquipo,
  Partido,
  PublicStatLine,
} from '../../domain/types';
import { calculateScorersLeaderboard } from '../../domain/scorers';
import { fetchPublicStats } from '../../services/tournamentService';
import { TeamAvatar } from '../shared/TeamAvatar';

interface ScorersViewProps {
  categoriaId: string;
  categoriaNombre: string;
  isPreviewMode: boolean;
  refreshVersion: number;
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
  onSelectTeam: (inscripcionId: string) => void;
}

export const ScorersView: React.FC<ScorersViewProps> = ({
  categoriaId,
  categoriaNombre,
  isPreviewMode,
  refreshVersion,
  equipos,
  inscripciones,
  partidos,
  onSelectTeam,
}) => {
  const [partidosStats, setPartidosStats] = useState<Record<string, PublicStatLine[]>>({});
  const [loading, setLoading] = useState<boolean>(!isPreviewMode);
  const [error, setError] = useState<string | null>(null);
  const [selectedEquipoId, setSelectedEquipoId] = useState<string>('all');
  const prevRefreshVersionRef = useRef<number>(refreshVersion);

  const loadScorers = useCallback(
    async (forceRefresh = false) => {
      if (isPreviewMode) {
        setPartidosStats({});
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const doc = await fetchPublicStats(categoriaId, forceRefresh);
        setPartidosStats(doc?.partidos ?? {});
      } catch (err) {
        console.error('Error al cargar goleadores:', err);
        setError('No pudimos cargar las estadísticas de goleadores. Reintentá en unos segundos.');
      } finally {
        setLoading(false);
      }
    },
    [categoriaId, isPreviewMode]
  );

  useEffect(() => {
    const isManualRefresh = prevRefreshVersionRef.current !== refreshVersion;
    prevRefreshVersionRef.current = refreshVersion;
    setSelectedEquipoId('all');
    void loadScorers(isManualRefresh);
  }, [loadScorers, refreshVersion]);

  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const teamOptions = useMemo(() => {
    return inscripciones
      .filter((i) => i.estado === 'aprobado')
      .map((i) => equipoMap.get(i.equipo_id))
      .filter((e): e is Equipo => Boolean(e))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [inscripciones, equipoMap]);

  const allScorers = useMemo(
    () =>
      calculateScorersLeaderboard({
        partidosStats,
        equipos,
        inscripciones,
        partidos,
        categoriaId,
      }),
    [partidosStats, equipos, inscripciones, partidos, categoriaId]
  );

  const visibleScorers = useMemo(() => {
    if (selectedEquipoId === 'all') return allScorers;
    return allScorers.filter((row) => row.equipo_id === selectedEquipoId);
  }, [allScorers, selectedEquipoId]);

  return (
    <section className="space-y-6" aria-label="Tabla de Goleadores">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Goleadores · {categoriaNombre}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ranking de anotadores calculado sobre partidos finalizados con estadísticas cargadas.
          </p>
        </div>

        {teamOptions.length > 0 && allScorers.length > 0 && (
          <div className="sm:w-64 shrink-0">
            <label htmlFor="scorers-team-filter" className="sr-only">
              Filtrar goleadores por equipo
            </label>
            <select
              id="scorers-team-filter"
              value={selectedEquipoId}
              onChange={(e) => setSelectedEquipoId(e.target.value)}
              className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-orange-600 focus:border-orange-600"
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

      {loading ? (
        <div
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
          aria-busy="true"
          aria-label="Cargando goleadores"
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
            onClick={() => void loadScorers(true)}
            className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 min-h-[44px]"
          >
            Reintentar
          </button>
        </div>
      ) : visibleScorers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2.5">
          <Medal className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">
            {allScorers.length === 0
              ? 'Todavía no hay puntos por jugador cargados'
              : 'Sin goleadores para este equipo'}
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {allScorers.length === 0
              ? `Cuando la administración cargue los puntos individuales de los partidos finalizados de ${categoriaNombre}, el ranking aparecerá aquí automáticamente.`
              : 'Probá seleccionando otro equipo o viendo la tabla general de la categoría.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pl-4 pr-2 w-12 text-center">#</th>
                  <th className="py-3 px-2">Jugador</th>
                  <th className="py-3 px-2">Equipo</th>
                  <th className="py-3 px-2 text-right w-14">PJ</th>
                  <th className="py-3 px-2 text-right w-20">PTS</th>
                  <th className="py-3 pl-2 pr-4 text-right w-20">PROM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleScorers.map((row) => {
                  const isLeader = row.posicion === 1;
                  return (
                    <tr
                      key={row.jugador_id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isLeader ? 'bg-orange-50/35' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 text-center font-mono text-xs font-bold tabular-nums">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md ${
                            row.posicion === 1
                              ? 'bg-orange-600 text-white'
                              : row.posicion === 2
                                ? 'bg-slate-800 text-white'
                                : row.posicion === 3
                                  ? 'bg-amber-100 text-amber-900'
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
                          className="inline-flex items-center gap-2 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg py-0.5"
                        >
                          <TeamAvatar
                            nombre={row.equipo_nombre}
                            nombreCorto={row.equipo_nombre_corto}
                            colorPrimario={row.equipo_color}
                            escudoUrl={row.equipo_escudo_url}
                            size="sm"
                          />
                          <span className="text-xs sm:text-sm font-medium text-slate-700 group-hover:text-orange-600 transition-colors truncate max-w-[110px] sm:max-w-[200px]">
                            <span className="sm:hidden">{row.equipo_nombre_corto}</span>
                            <span className="hidden sm:inline">{row.equipo_nombre}</span>
                          </span>
                        </button>
                      </td>

                      <td className="py-3 px-2 text-right font-mono text-xs sm:text-sm text-slate-600 tabular-nums">
                        {row.pj}
                      </td>

                      <td className="py-3 px-2 text-right font-display text-xl font-bold text-orange-600 tabular-nums">
                        {row.puntos}
                      </td>

                      <td className="py-3 pl-2 pr-4 text-right font-mono text-xs sm:text-sm font-semibold text-slate-800 tabular-nums">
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
