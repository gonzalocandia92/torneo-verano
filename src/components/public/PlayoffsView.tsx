import React, { useEffect, useMemo, useState } from 'react';
import { Award, BarChart3, GitBranch, Trophy } from 'lucide-react';
import type { Categoria, Equipo, InscripcionEquipo, Partido } from '../../domain/types';
import {
  PLAYOFF_FASE_CONFIG,
  buildPlayoffBracket,
  getPlayoffWinnerId,
  isPlayoffFase,
  type BracketSlot,
  type PlayoffFase,
} from '../../domain/playoffs';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import { MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';
import { TeamAvatar } from '../shared/TeamAvatar';

interface PlayoffsViewProps {
  categoria: Categoria;
  partidos: Partido[];
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  onSelectTeam: (inscripcionId: string) => void;
  onOpenMatchDetail: (partido: Partido) => void;
}

interface BracketMatchCardProps {
  partido: Partido;
  slotLabel: string;
  isFinal?: boolean;
  isOroCup?: boolean;
  inscripcionMap: Map<string, InscripcionEquipo>;
  equipoMap: Map<string, Equipo>;
  onSelectTeam: (inscripcionId: string) => void;
  onOpenMatchDetail: (partido: Partido) => void;
}

const BracketMatchCard: React.FC<BracketMatchCardProps> = ({
  partido,
  slotLabel,
  isFinal = false,
  isOroCup = false,
  inscripcionMap,
  equipoMap,
  onSelectTeam,
  onOpenMatchDetail,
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
  const canOpenStats = partido.estado === 'finalizado';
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
          isWinner ? 'bg-slate-100/90' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectTeam(inscripcionId)}
          disabled={!team}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-lg"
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
              team ? 'group-hover:underline' : ''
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
                ? 'font-bold text-slate-950'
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
          ? 'border-slate-300 shadow-sm'
          : 'border-slate-200 hover:border-slate-300'
      }`}
      style={
        isFinal && isOroCup
          ? { borderColor: 'var(--color-acento)', boxShadow: '0 0 0 1px var(--color-acento)' }
          : undefined
      }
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

      {(parcialesStr || canOpenStats) && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-100 px-1 flex items-center justify-between gap-2">
          {parcialesStr ? (
            <span className="font-mono text-[10px] text-slate-400 tabular-nums truncate">
              {parcialesStr}
            </span>
          ) : (
            <span />
          )}
          {canOpenStats && (
            <button
              type="button"
              onClick={() => onOpenMatchDetail(partido)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--color-primario)',
                color: 'var(--color-primario-fg)',
              }}
            >
              <BarChart3 className="w-3 h-3" />
              <span>Estadísticas</span>
            </button>
          )}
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
  categoria,
  partidos,
  inscripciones,
  equipos,
  onSelectTeam,
  onOpenMatchDetail,
}) => {
  const cupEntries = useMemo<Array<[string, string]>>(() => {
    const map = new Map<string, string>();
    for (const [id, nombre] of Object.entries(categoria.copas_playoff ?? {})) {
      map.set(id, nombre);
    }
    // Include any copa_id present on playoff matches if not in category map
    for (const p of partidos) {
      if (isPlayoffFase(p.fase) && p.copa_id && !map.has(p.copa_id)) {
        map.set(p.copa_id, p.copa_id);
      }
    }
    return Array.from(map.entries());
  }, [categoria.copas_playoff, partidos]);

  const [selectedCopaId, setSelectedCopaId] = useState<string>('');
  const [selectedMobileRound, setSelectedMobileRound] = useState<'all' | PlayoffFase>('all');

  const activeCopaId = useMemo(() => {
    if (selectedCopaId && cupEntries.some(([id]) => id === selectedCopaId)) {
      return selectedCopaId;
    }
    return cupEntries[0]?.[0] ?? null;
  }, [cupEntries, selectedCopaId]);

  const activeCopaNombre = useMemo(() => {
    if (!activeCopaId) return null;
    return cupEntries.find(([id]) => id === activeCopaId)?.[1] ?? activeCopaId;
  }, [cupEntries, activeCopaId]);

  useEffect(() => {
    setSelectedMobileRound('all');
  }, [categoria.id, activeCopaId]);

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const bracket = useMemo(
    () =>
      activeCopaId
        ? buildPlayoffBracket(partidos, activeCopaId)
        : { hasPlayoffs: false, rounds: [], thirdPlaceMatch: null, championInscripcionId: null },
    [partidos, activeCopaId]
  );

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

  const isOroCup = activeCopaId === 'oro';

  return (
    <section className="space-y-6" aria-label="Cuadro de Playoffs">
      {/* Section Header + Cup Segmented Control */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
                Playoffs · {categoria.nombre}
              </h1>
              {activeCopaNombre && (
                <span
                  className="text-xs font-bold px-2.5 py-1 rounded-lg"
                  style={
                    isOroCup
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
                  {activeCopaNombre}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Instancias eliminatorias directas. Los cruces de Playoffs no modifican la tabla de Fase Regular.
            </p>
          </div>

          {/* Mobile / Compact Round Filter */}
          {bracket.hasPlayoffs && bracket.rounds.length > 1 && (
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
              {bracket.rounds.map((r) => {
                const active = selectedMobileRound === r.fase;
                return (
                  <button
                    key={r.fase}
                    type="button"
                    onClick={() => setSelectedMobileRound(r.fase)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--color-primario)',
                            color: 'var(--color-primario-fg)',
                          }
                        : undefined
                    }
                    className={`px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? ''
                        : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {r.shortLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cup Selector: shown ONLY when category defines more than 1 cup */}
        {cupEntries.length > 1 && (
          <div
            className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-2xl"
            role="tablist"
            aria-label="Copas de Playoff"
          >
            {cupEntries.map(([copaId, copaNombre]) => {
              const active = activeCopaId === copaId;
              const isOro = copaId === 'oro';
              return (
                <button
                  key={copaId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCopaId(copaId)}
                  style={
                    active
                      ? isOro
                        ? {
                            backgroundColor: 'var(--color-acento)',
                            color: 'var(--color-acento-fg)',
                          }
                        : {
                            backgroundColor: 'var(--color-primario)',
                            color: 'var(--color-primario-fg)',
                          }
                      : undefined
                  }
                  className={`px-4 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                    active ? 'shadow-xs' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50'
                  }`}
                >
                  {isOro && <Trophy className="w-3.5 h-3.5" />}
                  <span>{copaNombre}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State when selected cup has no matches */}
      {!bracket.hasPlayoffs ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2.5">
          <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">
            Todavía no hay cruces cargados
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {activeCopaNombre
              ? `Cuando la organización programe las llaves de ${activeCopaNombre} (${categoria.nombre}), vas a poder seguir el cuadro completo desde aquí.`
              : `Cuando la organización programe los cruces eliminatorios de ${categoria.nombre}, vas a poder seguir las llaves completas desde aquí.`}
          </p>
        </div>
      ) : (
        <>
          {/* Champion Banner */}
          {championEquipo && bracket.championInscripcionId && (
            <div className="bg-slate-950 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--color-acento)',
                    color: 'var(--color-acento-fg)',
                  }}
                >
                  <Trophy className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Campeón · {activeCopaNombre ? `${activeCopaNombre} · ` : ''}
                    {categoria.nombre}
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
                          {isFinalRound && (
                            <Trophy
                              className="w-4 h-4"
                              style={{
                                color: isOroCup
                                  ? 'var(--color-acento-text)'
                                  : 'var(--color-primario)',
                              }}
                            />
                          )}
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
                                  isOroCup={isOroCup}
                                  inscripcionMap={inscripcionMap}
                                  equipoMap={equipoMap}
                                  onSelectTeam={onSelectTeam}
                                  onOpenMatchDetail={onOpenMatchDetail}
                                />
                              ) : (
                                <EmptyBracketSlotCard slot={slot} />
                              )}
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
                isOroCup={isOroCup}
                inscripcionMap={inscripcionMap}
                equipoMap={equipoMap}
                onSelectTeam={onSelectTeam}
                onOpenMatchDetail={onOpenMatchDetail}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
};
