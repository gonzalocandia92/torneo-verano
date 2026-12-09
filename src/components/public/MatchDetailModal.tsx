import React, { useEffect, useMemo } from 'react';
import { BarChart3, X } from 'lucide-react';
import type {
  Equipo,
  InscripcionEquipo,
  Partido,
  PublicStatLine,
} from '../../domain/types';
import { formatPartidoFaseLabel } from '../../domain/playoffs';
import { buildMatchBoxscore, type MatchBoxscoreTeam } from '../../domain/scorers';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import { MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';
import { TeamAvatar } from '../shared/TeamAvatar';

interface MatchDetailModalProps {
  partido: Partido;
  copasPlayoff?: Record<string, string>;
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  matchStats: PublicStatLine[];
  loadingStats: boolean;
  statsError: string | null;
  onRetryStats: () => void;
  onClose: () => void;
}

const TeamBoxscoreTable: React.FC<{
  team: Equipo | undefined;
  boxscore: MatchBoxscoreTeam;
  isWinner: boolean;
}> = ({ team, boxscore, isWinner }) => {
  const teamName = team?.nombre ?? 'Equipo';
  const shortName = team?.nombre_corto ?? 'EQ';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div
        className="px-4 py-3 flex items-center justify-between gap-3 border-b border-slate-200"
        style={{
          backgroundColor: 'var(--color-secundario)',
          color: 'var(--color-secundario-fg)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <TeamAvatar
            nombre={teamName}
            nombreCorto={shortName}
            colorPrimario={team?.color_primario ?? '#334155'}
            escudoUrl={team?.escudo_url}
            size="sm"
          />
          <h3 className="font-bold text-sm sm:text-base truncate">{teamName}</h3>
        </div>
        {isWinner && (
          <span
            className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md shrink-0"
            style={{
              backgroundColor: 'var(--color-acento)',
              color: 'var(--color-acento-fg)',
            }}
          >
            Ganador
          </span>
        )}
      </div>

      {boxscore.rows.length === 0 ? (
        <div className="p-5 text-center text-xs text-slate-500">
          Sin estadísticas individuales registradas para este equipo.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th scope="col" className="py-2.5 pl-3 pr-2">
                  Jugador
                </th>
                <th scope="col" className="py-2.5 px-1.5 text-right tabular-nums w-11">
                  PTS
                </th>
                <th scope="col" className="py-2.5 px-1.5 text-right tabular-nums w-11">
                  REB
                </th>
                <th scope="col" className="py-2.5 px-1.5 text-right tabular-nums w-11">
                  AST
                </th>
                <th scope="col" className="py-2.5 px-1.5 text-right tabular-nums w-11">
                  ROB
                </th>
                <th scope="col" className="py-2.5 px-1.5 text-right tabular-nums w-11">
                  TAP
                </th>
                <th scope="col" className="py-2.5 pl-1.5 pr-3 text-right tabular-nums w-12">
                  VAL
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
              {boxscore.rows.map((line) => (
                <tr key={line.jugador_id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pl-3 pr-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                        #{line.dorsal}
                      </span>
                      <span className="font-semibold text-slate-900 truncate">
                        {line.nombre_completo}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-1.5 text-right font-mono font-bold text-slate-950 tabular-nums">
                    {line.puntos}
                  </td>
                  <td className="py-2.5 px-1.5 text-right font-mono text-slate-700 tabular-nums">
                    {line.rebotes}
                  </td>
                  <td className="py-2.5 px-1.5 text-right font-mono text-slate-700 tabular-nums">
                    {line.asistencias}
                  </td>
                  <td className="py-2.5 px-1.5 text-right font-mono text-slate-700 tabular-nums">
                    {line.robos}
                  </td>
                  <td className="py-2.5 px-1.5 text-right font-mono text-slate-700 tabular-nums">
                    {line.tapones}
                  </td>
                  <td
                    className={`py-2.5 pl-1.5 pr-3 text-right font-mono font-semibold tabular-nums ${
                      line.valoracion < 0
                        ? 'text-red-700'
                        : line.valoracion > 0
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {line.valoracion}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50/90 text-xs font-bold text-slate-950">
                <td className="py-2.5 pl-3 pr-2 uppercase tracking-wider text-[11px]">Totales</td>
                <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                  {boxscore.totals.puntos}
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                  {boxscore.totals.rebotes}
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                  {boxscore.totals.asistencias}
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                  {boxscore.totals.robos}
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono tabular-nums">
                  {boxscore.totals.tapones}
                </td>
                <td
                  className={`py-2.5 pl-1.5 pr-3 text-right font-mono tabular-nums ${
                    boxscore.totals.valoracion < 0 ? 'text-red-700' : 'text-slate-950'
                  }`}
                >
                  {boxscore.totals.valoracion}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};

export const MatchDetailModal: React.FC<MatchDetailModalProps> = ({
  partido,
  copasPlayoff,
  inscripciones,
  equipos,
  matchStats,
  loadingStats,
  statsError,
  onRetryStats,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const localIns = inscripcionMap.get(partido.local_id);
  const visitIns = inscripcionMap.get(partido.visitante_id);
  const localTeam = localIns ? equipoMap.get(localIns.equipo_id) : undefined;
  const visitTeam = visitIns ? equipoMap.get(visitIns.equipo_id) : undefined;

  const isWo = partido.estado === 'wo_local' || partido.estado === 'wo_visitante';
  const localWon =
    partido.puntos_local !== null &&
    partido.puntos_visitante !== null &&
    partido.puntos_local > partido.puntos_visitante;
  const visitWon =
    partido.puntos_local !== null &&
    partido.puntos_visitante !== null &&
    partido.puntos_visitante > partido.puntos_local;

  const parcialesText = formatParciales(partido.parciales_json);
  const faseLabel = formatPartidoFaseLabel(partido, copasPlayoff);

  const boxscore = useMemo(
    () =>
      buildMatchBoxscore({
        lines: matchStats,
        localEquipoId: localIns?.equipo_id ?? '',
        visitanteEquipoId: visitIns?.equipo_id ?? '',
      }),
    [matchStats, localIns, visitIns]
  );

  const hasAnyStats = boxscore.local.rows.length > 0 || boxscore.visitante.rows.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Estadísticas del partido ${localTeam?.nombre ?? 'Local'} vs ${visitTeam?.nombre ?? 'Visitante'}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-50 w-full sm:max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--color-primario)',
            color: 'var(--color-primario-fg)',
          }}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider opacity-85 truncate">
              {faseLabel} · {formatMatchDateTime(partido.fecha_hora)} · {partido.cancha}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight truncate">
              Planilla Estadística del Partido
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del partido"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center hover:bg-black/15 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Scoreboard Summary */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">Marcador final</span>
              <div className="flex items-center gap-1.5">
                {isWo && <WoBadge />}
                <span className="font-semibold text-slate-700">
                  {MATCH_STATUS_LABEL[partido.estado]}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4">
              {/* Local */}
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamAvatar
                  nombre={localTeam?.nombre ?? 'Local'}
                  nombreCorto={localTeam?.nombre_corto ?? 'LOC'}
                  colorPrimario={localTeam?.color_primario ?? '#334155'}
                  escudoUrl={localTeam?.escudo_url}
                  size="md"
                />
                <div className="min-w-0">
                  <div
                    className={`text-sm sm:text-base truncate ${
                      localWon ? 'font-bold text-slate-950' : 'font-semibold text-slate-600'
                    }`}
                  >
                    {localTeam?.nombre ?? 'Local'}
                  </div>
                  <div className="text-[11px] text-slate-400">Local</div>
                </div>
              </div>

              {/* Center Score */}
              <div className="flex items-center gap-2 sm:gap-3 font-display text-3xl sm:text-4xl font-bold tabular-nums shrink-0">
                <span className={localWon ? 'text-slate-950' : 'text-slate-400'}>
                  {partido.puntos_local ?? '—'}
                </span>
                <span className="text-slate-300 text-2xl">-</span>
                <span className={visitWon ? 'text-slate-950' : 'text-slate-400'}>
                  {partido.puntos_visitante ?? '—'}
                </span>
              </div>

              {/* Visitante */}
              <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
                <div className="min-w-0">
                  <div
                    className={`text-sm sm:text-base truncate ${
                      visitWon ? 'font-bold text-slate-950' : 'font-semibold text-slate-600'
                    }`}
                  >
                    {visitTeam?.nombre ?? 'Visitante'}
                  </div>
                  <div className="text-[11px] text-slate-400">Visitante</div>
                </div>
                <TeamAvatar
                  nombre={visitTeam?.nombre ?? 'Visitante'}
                  nombreCorto={visitTeam?.nombre_corto ?? 'VIS'}
                  colorPrimario={visitTeam?.color_primario ?? '#334155'}
                  escudoUrl={visitTeam?.escudo_url}
                  size="md"
                />
              </div>
            </div>

            {parcialesText && (
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 font-medium">Parciales por cuarto</span>
                <span className="font-mono text-xs text-slate-700 tabular-nums">
                  {parcialesText}
                </span>
              </div>
            )}
          </div>

          {/* Boxscore Tables */}
          {loadingStats ? (
            <div className="space-y-3" aria-busy="true" aria-label="Cargando estadísticas del partido">
              <div className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
              <div className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
            </div>
          ) : statsError ? (
            <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-slate-700">{statsError}</p>
              <button
                type="button"
                onClick={onRetryStats}
                className="px-4 py-2 rounded-xl text-sm font-semibold min-h-[40px]"
                style={{
                  backgroundColor: 'var(--color-primario)',
                  color: 'var(--color-primario-fg)',
                }}
              >
                Reintentar
              </button>
            </div>
          ) : !hasAnyStats ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
              <BarChart3 className="w-8 h-8 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-900">
                Sin estadísticas individuales cargadas
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Todavía no se registraron planillas individuales (PTS, REB, AST, ROB, TAP, VAL) para este encuentro.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <TeamBoxscoreTable team={localTeam} boxscore={boxscore.local} isWinner={localWon} />
              <TeamBoxscoreTable
                team={visitTeam}
                boxscore={boxscore.visitante}
                isWinner={visitWon}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
