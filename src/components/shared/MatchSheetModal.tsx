import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Info, Lock, Printer, ShieldCheck, Users } from 'lucide-react';
import type {
  Partido,
  PlantelJugador,
  PlantelJugadorPrivado,
  PublicTournamentSnapshot,
} from '../../domain/types';
import { buildMatchSheetTeamData, type MatchSheetTeamData } from '../../domain/matchSheet';
import { formatPartidoFaseLabel } from '../../domain/playoffs';
import { formatMatchDateTime, formatParciales } from '../../domain/validation';
import {
  fetchPlantelesByInscripcion,
  fetchPlantelesPrivadoByInscripcion,
} from '../../services/tournamentService';
import { ConfBadge, MATCH_STATUS_LABEL, WoBadge } from './Badges';
import { TeamAvatar } from './TeamAvatar';

interface MatchSheetModalProps {
  partido: Partido;
  data: PublicTournamentSnapshot;
  viewerRole: 'admin' | 'delegado';
  delegateEquipoId?: string;
  plantelesPrivado?: PlantelJugadorPrivado[];
  onClose: () => void;
}

const TeamSheetColumn: React.FC<{
  sideLabel: 'LOCAL' | 'VISITANTE';
  team: MatchSheetTeamData;
  loading: boolean;
}> = ({ sideLabel, team, loading }) => {
  const teamName = team.equipo?.nombre ?? 'Equipo';
  const teamShort = team.equipo?.nombre_corto ?? 'EQ';
  const teamColor = team.equipo?.color_primario ?? '#334155';

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col print:rounded-lg print:border-slate-400 break-inside-avoid">
      {/* Team Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 print:bg-slate-100 print:py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <TeamAvatar
            nombre={teamName}
            nombreCorto={teamShort}
            colorPrimario={teamColor}
            escudoUrl={team.equipo?.escudo_url ?? null}
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {sideLabel}
            </div>
            <h3 className="font-display text-xl font-bold text-slate-950 leading-tight truncate">
              {teamName}
            </h3>
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap shrink-0">
          {loading
            ? '...'
            : `${team.players.length} ${team.players.length === 1 ? 'jugador' : 'jugadores'}`}
        </span>
      </div>

      {/* Informative Confederados Counter (Strictly Non-Blocking) */}
      <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-950 flex items-start gap-2 print:bg-amber-50 print:border-slate-300">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 print:text-slate-900" aria-hidden="true" />
        <div className="text-xs leading-snug">
          <div className="font-bold tabular-nums">{team.confSummaryText}</div>
          {!team.canViewDni && (
            <div className="text-[11px] text-amber-900/80 mt-0.5 print:text-slate-600">
              DNI del equipo rival oculto por privacidad.
            </div>
          )}
        </div>
      </div>

      {/* Players Table */}
      {loading ? (
        <div className="p-5 space-y-2.5" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : team.players.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-500">
          Sin jugadores habilitados cargados en este plantel.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-white print:border-slate-400">
                <th className="py-2.5 pl-3 pr-2 w-12 text-center">#</th>
                <th className="py-2.5 px-2">Nombre y Apellido</th>
                <th className="py-2.5 px-2 text-right w-24 sm:w-28">DNI</th>
                <th className="py-2.5 pl-2 pr-3 text-center w-14">CONF</th>
                <th className="hidden print:table-cell py-2 px-2 text-center w-20 border-l border-slate-300">
                  Faltas
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 print:divide-slate-300 text-sm">
              {team.players.map((row) => (
                <tr key={row.plantelId} className="hover:bg-slate-50/70 print:hover:bg-transparent">
                  <td className="py-2.5 pl-3 pr-2 text-center font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {row.dorsal}
                  </td>
                  <td className="py-2.5 px-2 font-medium text-slate-900 leading-snug">
                    {row.nombreCompleto}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums">
                    {team.canViewDni ? (
                      <span className="text-slate-700">{row.dni ?? '—'}</span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-sans"
                        title="Solo visible para administración y el delegado del propio equipo"
                      >
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Privado</span>
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pl-2 pr-3 text-center">
                    {row.esConfederado ? (
                      <ConfBadge />
                    ) : (
                      <span className="text-slate-300 text-xs">—</span>
                    )}
                  </td>
                  <td className="hidden print:table-cell py-2 px-2 text-center font-mono text-[10px] text-slate-400 tracking-widest border-l border-slate-300">
                    1 2 3 4 5
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && team.disabledCount > 0 && (
        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-500">
          Se omitieron {team.disabledCount}{' '}
          {team.disabledCount === 1 ? 'jugador inhabilitado' : 'jugadores inhabilitados'}.
        </div>
      )}
    </section>
  );
};

export const MatchSheetModal: React.FC<MatchSheetModalProps> = ({
  partido,
  data,
  viewerRole,
  delegateEquipoId,
  plantelesPrivado,
  onClose,
}) => {
  const [matchPlanteles, setMatchPlanteles] = useState<PlantelJugador[]>([]);
  const [adminPrivados, setAdminPrivados] = useState<PlantelJugadorPrivado[]>([]);
  const [loadingRosters, setLoadingRosters] = useState(true);

  useEffect(() => {
    document.body.classList.add('match-sheet-open');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('match-sheet-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Lazy-load ONLY the 2 teams involved in this match (zero reads of other teams or full `jugadores`)
  useEffect(() => {
    let cancelled = false;
    setLoadingRosters(true);

    const load = async () => {
      try {
        const [localRows, visitRows] = await Promise.all([
          fetchPlantelesByInscripcion(partido.local_id),
          fetchPlantelesByInscripcion(partido.visitante_id),
        ]);
        let privRows: PlantelJugadorPrivado[] = [];
        if (viewerRole === 'admin') {
          const [localPriv, visitPriv] = await Promise.all([
            fetchPlantelesPrivadoByInscripcion(partido.local_id),
            fetchPlantelesPrivadoByInscripcion(partido.visitante_id),
          ]);
          privRows = [...localPriv, ...visitPriv];
        }
        if (!cancelled) {
          setMatchPlanteles([...localRows, ...visitRows]);
          setAdminPrivados(privRows);
        }
      } catch (err) {
        console.error('Error al cargar planteles de planilla:', err);
      } finally {
        if (!cancelled) {
          setLoadingRosters(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [partido.local_id, partido.visitante_id, viewerRole]);

  const categoria = useMemo(
    () => data.categorias.find((c) => c.id === partido.categoria_id) ?? null,
    [data.categorias, partido.categoria_id]
  );

  const torneo = useMemo(
    () => (categoria ? (data.torneos.find((t) => t.id === categoria.torneo_id) ?? null) : null),
    [data.torneos, categoria]
  );

  const zona = useMemo(
    () => (partido.zona_id ? (data.zonas.find((z) => z.id === partido.zona_id) ?? null) : null),
    [data.zonas, partido.zona_id]
  );

  const localIns = useMemo(
    () => data.inscripciones.find((i) => i.id === partido.local_id) ?? null,
    [data.inscripciones, partido.local_id]
  );

  const visitanteIns = useMemo(
    () => data.inscripciones.find((i) => i.id === partido.visitante_id) ?? null,
    [data.inscripciones, partido.visitante_id]
  );

  const localEquipo = useMemo(
    () => (localIns ? (data.equipos.find((e) => e.id === localIns.equipo_id) ?? null) : null),
    [data.equipos, localIns]
  );

  const visitanteEquipo = useMemo(
    () =>
      visitanteIns ? (data.equipos.find((e) => e.id === visitanteIns.equipo_id) ?? null) : null,
    [data.equipos, visitanteIns]
  );

  const dniByJugadorId = useMemo(() => {
    const map = new Map<string, string>();
    if (viewerRole === 'admin') {
      for (const priv of adminPrivados) {
        map.set(priv.jugador_id, priv.dni);
      }
    } else if (viewerRole === 'delegado' && plantelesPrivado && delegateEquipoId) {
      for (const priv of plantelesPrivado) {
        if (priv.equipo_id === delegateEquipoId) {
          map.set(priv.jugador_id, priv.dni);
        }
      }
    }
    return map;
  }, [viewerRole, adminPrivados, plantelesPrivado, delegateEquipoId]);

  const canViewLocalDni =
    viewerRole === 'admin' ||
    (viewerRole === 'delegado' && Boolean(delegateEquipoId && localEquipo?.id === delegateEquipoId));

  const canViewVisitanteDni =
    viewerRole === 'admin' ||
    (viewerRole === 'delegado' &&
      Boolean(delegateEquipoId && visitanteEquipo?.id === delegateEquipoId));

  const localTeamData = useMemo(
    () =>
      buildMatchSheetTeamData({
        inscripcionId: partido.local_id,
        equipo: localEquipo,
        planteles: matchPlanteles,
        canViewDni: canViewLocalDni,
        dniByJugadorId,
      }),
    [partido.local_id, localEquipo, matchPlanteles, canViewLocalDni, dniByJugadorId]
  );

  const visitanteTeamData = useMemo(
    () =>
      buildMatchSheetTeamData({
        inscripcionId: partido.visitante_id,
        equipo: visitanteEquipo,
        planteles: matchPlanteles,
        canViewDni: canViewVisitanteDni,
        dniByJugadorId,
      }),
    [partido.visitante_id, visitanteEquipo, matchPlanteles, canViewVisitanteDni, dniByJugadorId]
  );

  const isFinished =
    partido.estado === 'finalizado' ||
    partido.estado === 'wo_local' ||
    partido.estado === 'wo_visitante';
  const isWo = partido.estado === 'wo_local' || partido.estado === 'wo_visitante';
  const parcialesStr = formatParciales(partido.parciales_json);

  const modalContent = (
    <div
      className="match-sheet-print-root fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm overflow-y-auto print:static print:inset-auto print:bg-white print:backdrop-blur-none print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-label="Planilla de Partido"
    >
      {/* Screen-only Sticky Action Bar */}
      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-slate-200 print:hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 -ml-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            {viewerRole === 'admin' ? (
              <>
                <ShieldCheck className="w-4 h-4 text-orange-600" />
                <span>Planilla Oficial · Administración</span>
              </>
            ) : (
              <>
                <Users className="w-4 h-4 text-orange-600" />
                <span>Planilla de Partido · Solo lectura</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir / Guardar PDF</span>
          </button>
        </div>
      </div>

      {/* Sheet Document */}
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-8 print:max-w-none print:px-0 print:py-0">
        <article className="bg-white border border-slate-200 rounded-2xl shadow-lg p-4 sm:p-6 space-y-5 print:border-0 print:rounded-none print:shadow-none print:p-0 print:space-y-4">
          {/* Official Header */}
          <header className="border-b border-slate-200 pb-4 space-y-3 print:border-slate-400 print:pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-orange-600 text-white flex items-center justify-center font-display text-xs font-bold print:bg-slate-900">
                    LB
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Planilla Oficial de Partido
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight leading-none">
                  {torneo?.nombre ?? 'Torneo'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  {categoria?.nombre ?? 'Categoría'}
                  {zona ? ` · ${zona.nombre}` : ''}
                </p>
              </div>

              <div className="text-left sm:text-right text-xs text-slate-600 space-y-0.5 tabular-nums">
                <div className="font-bold text-slate-900">
                  {formatPartidoFaseLabel(partido)} · {MATCH_STATUS_LABEL[partido.estado]}
                  {isWo && (
                    <span className="ml-1.5 inline-block align-middle">
                      <WoBadge />
                    </span>
                  )}
                </div>
                <div>{formatMatchDateTime(partido.fecha_hora)}</div>
                <div className="font-medium text-slate-800">{partido.cancha}</div>
              </div>
            </div>

            {/* Matchup Banner */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 print:bg-white print:border-slate-400 print:py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamAvatar
                  nombre={localEquipo?.nombre ?? 'Local'}
                  nombreCorto={localEquipo?.nombre_corto ?? 'LOC'}
                  colorPrimario={localEquipo?.color_primario ?? '#334155'}
                  escudoUrl={localEquipo?.escudo_url ?? null}
                  size="sm"
                />
                <span className="font-bold text-sm sm:text-base text-slate-950 truncate">
                  {localEquipo?.nombre ?? 'Local'}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {isFinished &&
                partido.puntos_local !== null &&
                partido.puntos_visitante !== null ? (
                  <div className="text-center">
                    <div className="font-display text-3xl font-bold text-slate-950 tabular-nums leading-none">
                      {partido.puntos_local} — {partido.puntos_visitante}
                    </div>
                    {parcialesStr && (
                      <div className="font-mono text-[10px] text-slate-500 mt-0.5 tabular-nums">
                        {parcialesStr}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 font-mono text-sm font-bold text-slate-400">
                    <span className="w-10 h-8 rounded-lg border border-dashed border-slate-300 inline-block print:border-solid print:border-slate-500" />
                    <span>vs</span>
                    <span className="w-10 h-8 rounded-lg border border-dashed border-slate-300 inline-block print:border-solid print:border-slate-500" />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 min-w-0 sm:flex-row-reverse">
                <TeamAvatar
                  nombre={visitanteEquipo?.nombre ?? 'Visitante'}
                  nombreCorto={visitanteEquipo?.nombre_corto ?? 'VIS'}
                  colorPrimario={visitanteEquipo?.color_primario ?? '#334155'}
                  escudoUrl={visitanteEquipo?.escudo_url ?? null}
                  size="sm"
                />
                <span className="font-bold text-sm sm:text-base text-slate-950 truncate">
                  {visitanteEquipo?.nombre ?? 'Visitante'}
                </span>
              </div>
            </div>
          </header>

          {/* Both Rosters Side-by-Side (Stacked on Mobile, 2 Columns on Desktop & Print) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-5 print:gap-4 items-start">
            <TeamSheetColumn sideLabel="LOCAL" team={localTeamData} loading={loadingRosters} />
            <TeamSheetColumn
              sideLabel="VISITANTE"
              team={visitanteTeamData}
              loading={loadingRosters}
            />
          </div>

          {/* Print-Only Signatures Footer */}
          <footer className="hidden print:grid grid-cols-3 gap-6 pt-8 mt-6 border-t border-slate-300 text-[11px] text-slate-600 text-center break-inside-avoid">
            <div className="space-y-1">
              <div className="h-8 border-b border-slate-400" />
              <div className="font-semibold">Firma Árbitro</div>
            </div>
            <div className="space-y-1">
              <div className="h-8 border-b border-slate-400" />
              <div className="font-semibold">Firma Mesa de Control</div>
            </div>
            <div className="space-y-1">
              <div className="h-8 border-b border-slate-400" />
              <div className="font-semibold">Firma Capitanes / Delegados</div>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
