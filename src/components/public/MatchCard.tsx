import React from 'react';
import { BarChart3 } from 'lucide-react';
import type { Equipo, InscripcionEquipo, Partido } from '../../domain/types';
import { formatPartidoFaseLabel, isPlayoffFase } from '../../domain/playoffs';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import { TeamAvatar } from '../shared/TeamAvatar';
import { MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';

interface MatchCardProps {
  partido: Partido;
  inscripcionMap: Map<string, InscripcionEquipo>;
  equipoMap: Map<string, Equipo>;
  copasPlayoff?: Record<string, string>;
  onSelectTeam?: (inscripcionId: string) => void;
  onOpenMatchDetail?: (partido: Partido) => void;
  highlightInscripcionId?: string | null;
}

export const MatchCard: React.FC<MatchCardProps> = ({
  partido,
  inscripcionMap,
  equipoMap,
  copasPlayoff,
  onSelectTeam,
  onOpenMatchDetail,
  highlightInscripcionId,
}) => {
  const localIns = inscripcionMap.get(partido.local_id);
  const visitIns = inscripcionMap.get(partido.visitante_id);
  const localTeam = localIns ? equipoMap.get(localIns.equipo_id) : undefined;
  const visitTeam = visitIns ? equipoMap.get(visitIns.equipo_id) : undefined;

  const isFinished =
    partido.estado === 'finalizado' ||
    partido.estado === 'wo_local' ||
    partido.estado === 'wo_visitante';
  const isWo = partido.estado === 'wo_local' || partido.estado === 'wo_visitante';
  const canOpenStats = partido.estado === 'finalizado' && Boolean(onOpenMatchDetail);

  const localWon =
    isFinished &&
    partido.puntos_local !== null &&
    partido.puntos_visitante !== null &&
    partido.puntos_local > partido.puntos_visitante;

  const visitWon =
    isFinished &&
    partido.puntos_local !== null &&
    partido.puntos_visitante !== null &&
    partido.puntos_visitante > partido.puntos_local;

  const parcialesText = formatParciales(partido.parciales_json);
  const faseLabel = formatPartidoFaseLabel(partido, copasPlayoff);
  const isOroPlayoff = isPlayoffFase(partido.fase) && partido.copa_id === 'oro';

  const renderTeamRow = (
    inscripcionId: string,
    team: Equipo | undefined,
    points: number | null,
    isWinner: boolean,
    isLoser: boolean,
    roleLabel: 'Local' | 'Visitante'
  ) => {
    const isHighlighted = highlightInscripcionId === inscripcionId;
    const teamName = team?.nombre ?? 'Equipo por definir';
    const shortName = team?.nombre_corto ?? 'TBD';

    return (
      <div className="flex items-center justify-between gap-3 py-1.5">
        <button
          type="button"
          onClick={() => onSelectTeam?.(inscripcionId)}
          disabled={!onSelectTeam || !team}
          className="flex items-center gap-3 min-w-0 flex-1 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-lg py-0.5 -ml-1 px-1"
          aria-label={`Ver plantel de ${teamName} (${roleLabel})`}
        >
          <TeamAvatar
            nombre={teamName}
            nombreCorto={shortName}
            colorPrimario={team?.color_primario ?? '#475569'}
            escudoUrl={team?.escudo_url}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <span
              className={`block truncate text-[15px] leading-snug transition-colors ${
                onSelectTeam && team ? 'group-hover:underline' : ''
              } ${
                isWinner
                  ? 'font-bold text-slate-950'
                  : isLoser
                    ? 'font-medium text-slate-500'
                    : isHighlighted
                      ? 'font-bold text-slate-900'
                      : 'font-semibold text-slate-800'
              }`}
            >
              {teamName}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`font-display tabular-nums text-2xl leading-none min-w-[2.25rem] text-right ${
              !isFinished
                ? 'text-slate-300 font-semibold'
                : isWinner
                  ? 'text-slate-950 font-bold'
                  : 'text-slate-400 font-semibold'
            }`}
          >
            {isFinished && points !== null ? points : '—'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <article
      className="bg-white border border-slate-200 rounded-2xl p-4 transition-colors hover:border-slate-300"
      aria-label={`${faseLabel}: ${localTeam?.nombre ?? 'Local'} contra ${visitTeam?.nombre ?? 'Visitante'}`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 pb-2.5 mb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          {isPlayoffFase(partido.fase) && (
            <>
              <span
                className="font-bold px-1.5 py-0.5 rounded shrink-0 text-[11px]"
                style={
                  isOroPlayoff
                    ? {
                        backgroundColor: 'var(--color-acento)',
                        color: 'var(--color-acento-fg)',
                      }
                    : {
                        backgroundColor: 'var(--color-secundario)',
                        color: 'var(--color-secundario-fg)',
                      }
                }
              >
                {faseLabel}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-medium text-slate-700 tabular-nums">
            {formatMatchDateTime(partido.fecha_hora)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{partido.cancha}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isWo && <WoBadge />}
          <span className={`font-semibold whitespace-nowrap ${MATCH_STATUS_COLOR[partido.estado]}`}>
            {MATCH_STATUS_LABEL[partido.estado]}
          </span>
        </div>
      </div>

      {/* Card Body: Local above, Visitante below */}
      <div className="space-y-1">
        {renderTeamRow(
          partido.local_id,
          localTeam,
          partido.puntos_local,
          localWon,
          visitWon,
          'Local'
        )}
        {renderTeamRow(
          partido.visitante_id,
          visitTeam,
          partido.puntos_visitante,
          visitWon,
          localWon,
          'Visitante'
        )}
      </div>

      {/* Optional Footer: Quarter partials + Boxscore trigger on finished matches */}
      {(parcialesText || canOpenStats) && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          {parcialesText ? (
            <span className="font-mono text-[11px] text-slate-600 tabular-nums tracking-tight">
              {parcialesText}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">Marcador confirmado</span>
          )}

          {canOpenStats && (
            <button
              type="button"
              onClick={() => onOpenMatchDetail?.(partido)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 ml-auto"
              style={{
                backgroundColor: 'var(--color-primario)',
                color: 'var(--color-primario-fg)',
              }}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Ver estadísticas</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
};
