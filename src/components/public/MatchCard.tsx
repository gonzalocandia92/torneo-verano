import React from 'react';
import type { Equipo, InscripcionEquipo, Partido } from '../../domain/types';
import { formatPartidoFaseLabel, isPlayoffFase } from '../../domain/playoffs';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import { TeamAvatar } from '../shared/TeamAvatar';
import { MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';

interface MatchCardProps {
  partido: Partido;
  inscripcionMap: Map<string, InscripcionEquipo>;
  equipoMap: Map<string, Equipo>;
  onSelectTeam?: (inscripcionId: string) => void;
  highlightInscripcionId?: string | null;
}

export const MatchCard: React.FC<MatchCardProps> = ({
  partido,
  inscripcionMap,
  equipoMap,
  onSelectTeam,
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
          className="flex items-center gap-3 min-w-0 flex-1 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg py-0.5 -ml-1 px-1"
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
                onSelectTeam && team ? 'group-hover:text-orange-600' : ''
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
      aria-label={`${formatPartidoFaseLabel(partido)}: ${localTeam?.nombre ?? 'Local'} contra ${visitTeam?.nombre ?? 'Visitante'}`}
    >
      {/* Card Header: unboxed clean metadata per DESIGN_SYSTEM.md & zero-pill rule */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 pb-2.5 mb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          {isPlayoffFase(partido.fase) && (
            <>
              <span className="font-bold text-orange-600 shrink-0">
                {formatPartidoFaseLabel(partido)}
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

      {/* Optional Footer: Quarter partials in compact monospace */}
      {parcialesText && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-400 font-medium">Parciales</span>
          <span className="font-mono text-[11px] text-slate-600 tabular-nums tracking-tight">
            {parcialesText}
          </span>
        </div>
      )}
    </article>
  );
};
