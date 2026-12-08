import React, { useMemo, useState } from 'react';
import { Award, GitBranch, Trophy } from 'lucide-react';
import type { Equipo, InscripcionEquipo, Partido } from '../../domain/types';
import {
  PLAYOFF_FASE_CONFIG,
  buildPlayoffBracket,
  getPlayoffWinnerId,
  type BracketSlot,
  type PlayoffFase,
} from '../../domain/playoffs';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import { MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';
import { TeamAvatar } from '../shared/TeamAvatar';

interface PlayoffsViewProps {
  categoriaNombre: string;
  partidos: Partido[];
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  onSelectTeam: (inscripcionId: string) => void;
}

interface BracketMatchCardProps {
  partido: Partido;
  slotLabel: string;
  isFinal?: boolean;
  inscripcionMap: Map<string, InscripcionEquipo>;
  equipoMap: Map<string, Equipo>;
  onSelectTeam: (inscripcionId: string) => void;
}

const BracketMatchCard: React.FC<BracketMatchCardProps> = ({
  partido,
  slotLabel,
  isFinal = false,
  inscripcionMap,
  equipoMap,
  onSelectTeam,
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
  const winnerId = getPlayoffWinnerId(partido);
  const localWon = winnerId === partido.local_id;
  const visitWon = winnerId === partido.visitante_id;
  const parcialesStr = formatParciales(partido.parciales_json);

  const renderRow = (
    inscripcionId: string,
    team: Equipo | undefined,
    points: number | null,
    isWinner: boolean,
    isLoser: boolean
  ) => {
    const teamName = team?.nombre ?? 'Por definir';
    const shortName = team?.nombre_corto ?? 'TBD';

    return (
      <div
        className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl transition-colors ${
          isWinner ? 'bg-orange-50/70' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectTeam(inscripcionId)}
          disabled={!team}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg"
        >
          <TeamAvatar
            nombre={teamName}
            nombreCorto={shortName}
            colorPrimario={team?.color_primario ?? '#475569'}
            escudoUrl={team?.escudo_url}
            size="sm"
          />
          <span
            className={`block truncate text-sm leading-snug transition-colors ${
              team ? 'group-hover:text-orange-600' : ''
            } ${
              isWinner
                ? 'font-bold text-slate-950'
                : isLoser
                  ? 'font-medium text-slate-400'
                  : 'font-semibold text-slate-800'
            }`}
          >
            {teamName}
          </span>
        </button>

        <span
          className={`font-display text-2xl leading-none tabular-nums min-w-[2rem] text-right ${
            !isFinished
              ? 'text-slate-300 font-semibold'
              : isWinner
                ? 'text-orange-600 font-bold'
                : 'text-slate-400 font-semibold'
          }`}
        >
          {isFinished && points !== null ? points : '—'}
        </span>
      </div>
    );
  };

  return (
    <article
      className={`bg-white rounded-2xl p-3 border transition-colors ${
        isFinal
          ? 'border-orange-300 ring-1 ring-orange-100 shadow-sm'
          : 'border-slate-200 hover:border-slate-300'
      }`}
      aria-label={`${slotLabel}: ${localTeam?.nombre ?? 'Local'} contra ${visitTeam?.nombre ?? 'Visitante'}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pb-2 mb-1.5 border-b border-slate-100 px-1">
        <span className="font-bold uppercase tracking-wider text-slate-700 truncate">
          {slotLabel}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {isWo && <WoBadge />}
          <span className={`font-semibold whitespace-nowrap ${MATCH_STATUS_COLOR[partido.estado]}`}>
            {MATCH_STATUS_LABEL[partido.estado]}
          </span>
        </div>
      </div>

      <div className="space-y-1">
        {renderRow(partido.local_id, localTeam, partido.puntos_local, localWon, visitWon)}
        {renderRow(partido.visitante_id, visitTeam, partido.puntos_visitante, visitWon, localWon)}
      </div>

      <div className="mt-2 pt-2 border-t border-slate-100 px-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="tabular-nums truncate">{formatMatchDateTime(partido.fecha_hora)}</span>
        <span className="truncate font-medium text-slate-600">{partido.cancha}</span>
      </div>

      {parcialesStr && (
        <div className="mt-1 px-1 font-mono text-[10px] text-slate-400 tabular-nums truncate">
          {parcialesStr}
        </div>
      )}
    </article>
  );
};

const EmptyBracketSlotCard: React.FC<{ slot: BracketSlot }> = ({ slot }) => {
  const meta = PLAYOFF_FASE_CONFIG[slot.fase];
  const slotTitle = meta.maxSlots === 1 ? meta.label : `Llave #${slot.ordenLlave}`;
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5 text-slate-400">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 pb-2 mb-2 border-b border-slate-200/70">
        {slotTitle}
      </div>
      <div className="space-y-2 text-xs font-medium">
        <div className="flex items-center justify-between py-1">
          <span>Equipo a definir</span>
          <span className="font-mono">—</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span>Equipo a definir</span>
          <span className="font-mono">—</span>
        </div>
      </div>
    </div>
  );
};

export const PlayoffsView: React.FC<PlayoffsViewProps> = ({
  categoriaNombre,
  partidos,
  inscripciones,
  equipos,
  onSelectTeam,
}) => {
  const [selectedMobileRound, setSelectedMobileRound] = useState<'all' | PlayoffFase>('all');

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const bracket = useMemo(() => buildPlayoffBracket(partidos), [partidos]);

  const championEquipo = useMemo(() => {
    if (!bracket.championInscripcionId) return null;
    const ins = inscripcionMap.get(bracket.championInscripcionId);
    if (!ins) return null;
    return equipoMap.get(ins.equipo_id) ?? null;
  }, [bracket.championInscripcionId, inscripcionMap, equipoMap]);

  const visibleRounds = useMemo(() => {
    if (selectedMobileRound === 'all') return bracket.rounds;
    const match = bracket.rounds.filter((r) => r.fase === selectedMobileRound);
    return match.length > 0 ? match : bracket.rounds;
  }, [bracket.rounds, selectedMobileRound]);

  if (!bracket.hasPlayoffs) {
    return (
      <section className="space-y-6" aria-label="Cuadro de Playoffs">
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2.5">
          <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">
            Playoffs todavía no definidos
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Cuando la organización programe los cruces eliminatorios de{' '}
            <span className="font-semibold text-slate-700">{categoriaNombre}</span>, vas a poder
            seguir las llaves completas desde aquí.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label="Cuadro de Playoffs">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Playoffs · {categoriaNombre}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Instancias eliminatorias directas. Los cruces de Playoffs no modifican la tabla de Fase Regular.
          </p>
        </div>

        {/* Mobile / Compact Round Filter */}
        {bracket.rounds.length > 1 && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
            role="group"
            aria-label="Filtrar instancia de Playoffs"
          >
            <button
              type="button"
              onClick={() => setSelectedMobileRound('all')}
              className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedMobileRound === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
              }`}
            >
              Cuadro completo
            </button>
            {bracket.rounds.map((r) => (
              <button
                key={r.fase}
                type="button"
                onClick={() => setSelectedMobileRound(r.fase)}
                className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedMobileRound === r.fase
                    ? 'bg-orange-600 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                }`}
              >
                {r.shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Champion Banner */}
      {championEquipo && bracket.championInscripcionId && (
        <div className="bg-slate-950 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-orange-400">
                Campeón · {categoriaNombre}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-bold tracking-tight truncate">
                {championEquipo.nombre}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTeam(bracket.championInscripcionId!)}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            Ver plantel campeón
          </button>
        </div>
      )}

      {/* Main Responsive Bracket */}
      {visibleRounds.length > 0 && (
        <div className="overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
          <div
            className={`flex items-stretch gap-5 ${
              visibleRounds.length === 1 ? 'max-w-md' : 'min-w-max lg:min-w-0'
            }`}
          >
            {visibleRounds.map((round, roundIdx) => {
              const isFinalRound = round.fase === 'final';
              return (
                <div
                  key={round.fase}
                  className={`flex flex-col ${
                    visibleRounds.length === 1
                      ? 'w-full'
                      : 'w-[280px] sm:w-[300px] lg:w-auto lg:flex-1 lg:min-w-[260px]'
                  }`}
                >
                  {/* Round Column Header */}
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-4">
                    <h2 className="font-display text-xl font-bold text-slate-900 tracking-tight flex items-center gap-1.5">
                      {isFinalRound && <Trophy className="w-4 h-4 text-orange-600" />}
                      <span>{round.label}</span>
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                      {round.slots.filter((s) => s.partido !== null).length}/{round.slots.length}
                    </span>
                  </div>

                  {/* Vertically Balanced Matchup Column */}
                  <div className="flex-1 flex flex-col justify-around gap-4 relative">
                    {round.slots.map((slot) => {
                      const slotLabel =
                        PLAYOFF_FASE_CONFIG[slot.fase].maxSlots === 1
                          ? PLAYOFF_FASE_CONFIG[slot.fase].label
                          : `Llave #${slot.ordenLlave}`;
                      return (
                        <div key={`${slot.fase}-${slot.ordenLlave}`} className="relative">
                          {slot.partido ? (
                            <BracketMatchCard
                              partido={slot.partido}
                              slotLabel={slotLabel}
                              isFinal={isFinalRound}
                              inscripcionMap={inscripcionMap}
                              equipoMap={equipoMap}
                              onSelectTeam={onSelectTeam}
                            />
                          ) : (
                            <EmptyBracketSlotCard slot={slot} />
                          )}
                          {/* Subtle horizontal connector tick on desktop between rounds */}
                          {roundIdx < visibleRounds.length - 1 && (
                            <span
                              aria-hidden="true"
                              className="hidden lg:block absolute top-1/2 -right-5 w-5 h-px bg-slate-300"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Third-Place Match Card (if scheduled) */}
      {bracket.thirdPlaceMatch && (
        <div className="pt-2 border-t border-slate-200 max-w-md space-y-3">
          <h2 className="font-display text-xl font-bold text-slate-900 tracking-tight flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-600" />
            <span>Definición por el 3er Puesto</span>
          </h2>
          <BracketMatchCard
            partido={bracket.thirdPlaceMatch}
            slotLabel="3er Puesto"
            inscripcionMap={inscripcionMap}
            equipoMap={equipoMap}
            onSelectTeam={onSelectTeam}
          />
        </div>
      )}
    </section>
  );
};
