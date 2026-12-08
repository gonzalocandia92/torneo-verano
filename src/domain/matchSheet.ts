import type { Equipo, PlantelJugador } from './types';

export interface MatchSheetPlayerRow {
  plantelId: string;
  jugadorId: string;
  dorsal: number;
  nombreCompleto: string;
  dni: string | null;
  esConfederado: boolean;
}

export interface MatchSheetTeamData {
  inscripcionId: string;
  equipo: Equipo | null;
  players: MatchSheetPlayerRow[];
  confederadosCount: number;
  disabledCount: number;
  canViewDni: boolean;
  confSummaryText: string;
}

export function formatConfederadosSummary(count: number): string {
  return `Confederados en plantel: ${count} — Máximo 3 en cancha`;
}

/**
 * Pure builder for one team's official Match Sheet (Planilla de Partido).
 * - Includes ONLY enabled players (`habilitado === true`).
 * - Sorts ascending by `dorsal`, then alphabetically by `nombre_completo`.
 * - Exposes DNI ONLY when `canViewDni === true` (Admin or Delegate of this team).
 * - Confederados counter is strictly informative and never blocks or filters players.
 */
export function buildMatchSheetTeamData(params: {
  inscripcionId: string;
  equipo: Equipo | null;
  planteles: PlantelJugador[];
  canViewDni: boolean;
  dniByJugadorId?: ReadonlyMap<string, string>;
}): MatchSheetTeamData {
  const teamRoster = params.planteles.filter(
    (p) => p.inscripcion_equipo_id === params.inscripcionId
  );

  const enabled = teamRoster.filter((p) => p.habilitado);
  const disabledCount = teamRoster.length - enabled.length;

  const players: MatchSheetPlayerRow[] = enabled
    .sort(
      (a, b) =>
        a.dorsal - b.dorsal || a.nombre_completo.localeCompare(b.nombre_completo, 'es')
    )
    .map((p) => ({
      plantelId: p.id,
      jugadorId: p.jugador_id,
      dorsal: p.dorsal,
      nombreCompleto: p.nombre_completo,
      dni: params.canViewDni ? (params.dniByJugadorId?.get(p.jugador_id) ?? null) : null,
      esConfederado: p.es_confederado,
    }));

  const confederadosCount = players.filter((p) => p.esConfederado).length;

  return {
    inscripcionId: params.inscripcionId,
    equipo: params.equipo,
    players,
    confederadosCount,
    disabledCount,
    canViewDni: params.canViewDni,
    confSummaryText: formatConfederadosSummary(confederadosCount),
  };
}
