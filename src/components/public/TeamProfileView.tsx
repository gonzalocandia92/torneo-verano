import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import type {
  Equipo,
  InscripcionEquipo,
  Partido,
  PlantelJugador,
  Torneo,
  Zona,
} from '../../domain/types';
import { calculateStandings } from '../../domain/standings';
import { fetchPlantelesByInscripcion } from '../../services/tournamentService';
import { TeamAvatar } from '../shared/TeamAvatar';
import { ConfBadge } from '../shared/Badges';
import { MatchCard } from './MatchCard';

interface TeamProfileViewProps {
  torneo: Torneo;
  copasPlayoff?: Record<string, string>;
  inscripcionId: string;
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  zonas: Zona[];
  partidos: Partido[];
  isPreviewMode: boolean;
  previewPlanteles?: PlantelJugador[];
  cachedRoster?: PlantelJugador[];
  onRosterLoaded: (inscripcionId: string, rows: PlantelJugador[]) => void;
  refreshVersion: number;
  onBack: () => void;
  onSelectTeam: (inscripcionId: string) => void;
  onOpenMatchDetail: (partido: Partido) => void;
}

export const TeamProfileView: React.FC<TeamProfileViewProps> = ({
  torneo,
  copasPlayoff,
  inscripcionId,
  inscripciones,
  equipos,
  zonas,
  partidos,
  isPreviewMode,
  previewPlanteles,
  cachedRoster,
  onRosterLoaded,
  refreshVersion,
  onBack,
  onSelectTeam,
  onOpenMatchDetail,
}) => {
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  useEffect(() => {
    if (isPreviewMode) {
      setLoadingRoster(false);
      setRosterError(null);
      return;
    }
    if (cachedRoster !== undefined) {
      setLoadingRoster(false);
      setRosterError(null);
      return;
    }

    let cancelled = false;
    setLoadingRoster(true);
    setRosterError(null);

    void fetchPlantelesByInscripcion(inscripcionId)
      .then((rows) => {
        if (!cancelled) {
          onRosterLoaded(inscripcionId, rows);
        }
      })
      .catch((err) => {
        console.error('Error al cargar plantel del equipo:', err);
        if (!cancelled) {
          setRosterError('No pudimos cargar la Lista de Buena Fe. Intentá nuevamente.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRoster(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [inscripcionId, isPreviewMode, cachedRoster, onRosterLoaded, refreshVersion]);

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const zonaMap = useMemo(() => new Map(zonas.map((z) => [z.id, z])), [zonas]);

  const inscripcion = inscripcionMap.get(inscripcionId);
  const equipo = inscripcion ? equipoMap.get(inscripcion.equipo_id) : undefined;
  const zona = inscripcion?.zona_id ? zonaMap.get(inscripcion.zona_id) : undefined;

  const standing = useMemo(() => {
    if (!inscripcion) return null;
    const rows = calculateStandings({
      inscripciones,
      equipos,
      partidos,
      scoring: torneo,
      categoriaId: inscripcion.categoria_id,
      zonaId: inscripcion.zona_id,
    });
    return rows.find((r) => r.inscripcion_id === inscripcionId) ?? null;
  }, [inscripcion, inscripciones, equipos, partidos, torneo, inscripcionId]);

  const roster = useMemo(() => {
    const source = isPreviewMode
      ? (previewPlanteles ?? []).filter((p) => p.inscripcion_equipo_id === inscripcionId)
      : (cachedRoster ?? []);
    return [...source].sort(
      (a, b) => a.dorsal - b.dorsal || a.nombre_completo.localeCompare(b.nombre_completo, 'es')
    );
  }, [isPreviewMode, previewPlanteles, cachedRoster, inscripcionId]);

  const confCount = useMemo(
    () => roster.filter((p) => p.es_confederado).length,
    [roster]
  );

  const teamPartidos = useMemo(() => {
    return partidos
      .filter((p) => p.local_id === inscripcionId || p.visitante_id === inscripcionId)
      .sort((a, b) => a.numero_fecha - b.numero_fecha || a.fecha_hora.localeCompare(b.fecha_hora));
  }, [partidos, inscripcionId]);

  const upcomingPartidos = teamPartidos.filter(
    (p) => p.estado === 'programado' || p.estado === 'postergado' || p.estado === 'en_vivo'
  );
  const playedPartidos = teamPartidos.filter(
    (p) => p.estado === 'finalizado' || p.estado === 'wo_local' || p.estado === 'wo_visitante'
  );

  if (!inscripcion || !equipo) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <p className="text-slate-600">No se encontró el equipo seleccionado.</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-6" aria-label={`Perfil de ${equipo.nombre}`}>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-950 min-h-[44px] -ml-1 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver
      </button>

      {/* Team Hero Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamAvatar
              nombre={equipo.nombre}
              nombreCorto={equipo.nombre_corto}
              colorPrimario={equipo.color_primario}
              escudoUrl={equipo.escudo_url}
              size="lg"
            />
            <div>
              <h1 className="text-3xl font-bold text-slate-950 tracking-tight leading-none">
                {equipo.nombre}
              </h1>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="font-mono font-medium text-slate-700">{equipo.nombre_corto}</span>
                {zona && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{zona.nombre}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{torneo.nombre}</span>
              </div>
            </div>
          </div>

          {standing && (
            <div className="grid grid-cols-4 gap-3 sm:gap-5 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <div className="text-center">
                <div className="text-[11px] font-semibold text-slate-400 uppercase">Pos</div>
                <div className="font-display text-2xl font-bold text-slate-950 tabular-nums">
                  {standing.posicion}°
                </div>
              </div>
              <div className="text-center">
                <div className="text-[11px] font-semibold text-slate-400 uppercase">G-P</div>
                <div className="font-display text-2xl font-bold text-slate-950 tabular-nums">
                  {standing.pg}-{standing.pp}
                </div>
              </div>
              <div className="text-center">
                <div className="text-[11px] font-semibold text-slate-400 uppercase">DIF</div>
                <div
                  className={`font-display text-2xl font-bold tabular-nums ${
                    standing.dif > 0
                      ? 'text-emerald-700'
                      : standing.dif < 0
                        ? 'text-red-700'
                        : 'text-slate-700'
                  }`}
                >
                  {standing.dif > 0 ? `+${standing.dif}` : standing.dif}
                </div>
              </div>
              <div className="text-center">
                <div className="text-[11px] font-semibold text-slate-400 uppercase">PTS</div>
                <div
                  className="font-display text-2xl font-bold tabular-nums"
                  style={{ color: 'var(--color-primario)' }}
                >
                  {standing.pts}
                </div>
              </div>
            </div>
          )}
        </div>

        {equipo.descripcion && (
          <p className="text-sm text-slate-600 leading-relaxed mt-4 pt-3 border-t border-slate-100 max-w-3xl">
            {equipo.descripcion}
          </p>
        )}
      </div>

      {/* Main Content Split on Desktop: Roster + Matches */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Lista de Buena Fe (Public View: NO DNI, NO phone; loaded lazily for this team only) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Lista de Buena Fe
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {loadingRoster ? (
                  'Cargando plantel...'
                ) : (
                  <>
                    {roster.length} {roster.length === 1 ? 'jugador' : 'jugadores'} ·{' '}
                    <span className="font-semibold text-amber-700">
                      {confCount} {confCount === 1 ? 'confederado' : 'confederados'}
                    </span>{' '}
                    (máx. 3 simultáneos en cancha)
                  </>
                )}
              </p>
            </div>
          </div>

          {loadingRoster ? (
            <div className="p-5 space-y-3" aria-busy="true" aria-label="Cargando Lista de Buena Fe">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-11 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : rosterError ? (
            <div className="p-8 text-center text-sm text-red-700">{rosterError}</div>
          ) : roster.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Users className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm text-slate-500">
                Este equipo todavía no tiene jugadores cargados en el plantel.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100" aria-label="Plantel de jugadores">
              {roster.map((player) => (
                <li
                  key={player.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 font-mono text-sm font-semibold tabular-nums flex items-center justify-center shrink-0">
                      #{player.dorsal}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-semibold text-slate-900 truncate">
                          {player.nombre_completo}
                        </span>
                        {player.es_confederado && <ConfBadge />}
                      </div>
                      {!player.habilitado && (
                        <span className="text-xs text-red-700 font-medium">No habilitado</span>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Team Matches */}
        <div className="lg:col-span-5 space-y-5">
          {upcomingPartidos.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Próximos Partidos
              </h2>
              <div className="space-y-3">
                {upcomingPartidos.map((p) => (
                  <MatchCard
                    key={p.id}
                    partido={p}
                    inscripcionMap={inscripcionMap}
                    equipoMap={equipoMap}
                    copasPlayoff={copasPlayoff}
                    onSelectTeam={onSelectTeam}
                    onOpenMatchDetail={onOpenMatchDetail}
                    highlightInscripcionId={inscripcionId}
                  />
                ))}
              </div>
            </div>
          )}

          {playedPartidos.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                Resultados
              </h2>
              <div className="space-y-3">
                {playedPartidos.map((p) => (
                  <MatchCard
                    key={p.id}
                    partido={p}
                    inscripcionMap={inscripcionMap}
                    equipoMap={equipoMap}
                    copasPlayoff={copasPlayoff}
                    onSelectTeam={onSelectTeam}
                    onOpenMatchDetail={onOpenMatchDetail}
                    highlightInscripcionId={inscripcionId}
                  />
                ))}
              </div>
            </div>
          )}

          {teamPartidos.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
              No hay partidos programados para este equipo todavía.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
