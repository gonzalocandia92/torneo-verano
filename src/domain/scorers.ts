import type {
  Equipo,
  EstadisticaPartido,
  InscripcionEquipo,
  Partido,
  PlantelJugador,
  ScorerRow,
} from './types';

export const MAX_PLAYER_MATCH_POINTS = 200;

export function makeEstadisticaPartidoId(partidoId: string, jugadorId: string): string {
  return `${partidoId}__${jugadorId}`;
}

export function isValidPlayerPoints(puntos: number): boolean {
  return Number.isInteger(puntos) && puntos >= 0 && puntos <= MAX_PLAYER_MATCH_POINTS;
}

export interface CalculateScorersParams {
  estadisticas: EstadisticaPartido[];
  planteles: PlantelJugador[];
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
  categoriaId: string;
}

/**
 * Computes the category Goleadores (top scorers) leaderboard strictly from public
 * non-PII data (`estadisticas_partido`, `planteles_jugadores`, `equipos`).
 *
 * - Counts only stats belonging to `categoriaId` and `finalizado` matches.
 * - Counts distinct matches (`pj`) per player, including 0-point games if recorded.
 * - Excludes players with 0 total points from the leaderboard output.
 * - Sorts by: Total Points DESC -> Average (PPG) DESC -> Games Played ASC -> Name ASC.
 */
export function calculateScorersLeaderboard({
  estadisticas,
  planteles,
  equipos,
  inscripciones,
  partidos,
  categoriaId,
}: CalculateScorersParams): ScorerRow[] {
  const finishedPartidoIds = new Set(
    partidos
      .filter((p) => p.categoria_id === categoriaId && p.estado === 'finalizado')
      .map((p) => p.id)
  );

  const plantelByJugador = new Map<string, PlantelJugador>();
  for (const pl of planteles) {
    if (pl.categoria_id === categoriaId) {
      plantelByJugador.set(pl.jugador_id, pl);
    }
  }

  const equipoMap = new Map(equipos.map((e) => [e.id, e]));
  const inscripcionByEquipo = new Map<string, InscripcionEquipo>();
  for (const ins of inscripciones) {
    if (ins.categoria_id === categoriaId) {
      inscripcionByEquipo.set(ins.equipo_id, ins);
    }
  }

  const accByJugador = new Map<
    string,
    {
      jugador_id: string;
      equipo_id: string;
      partidoIds: Set<string>;
      puntos: number;
    }
  >();

  for (const stat of estadisticas) {
    if (stat.categoria_id !== categoriaId) continue;
    if (!finishedPartidoIds.has(stat.partido_id)) continue;
    if (!isValidPlayerPoints(stat.puntos)) continue;

    let entry = accByJugador.get(stat.jugador_id);
    if (!entry) {
      entry = {
        jugador_id: stat.jugador_id,
        equipo_id: stat.equipo_id,
        partidoIds: new Set<string>(),
        puntos: 0,
      };
      accByJugador.set(stat.jugador_id, entry);
    }
    if (!entry.partidoIds.has(stat.partido_id)) {
      entry.partidoIds.add(stat.partido_id);
      entry.puntos += stat.puntos;
      entry.equipo_id = stat.equipo_id;
    }
  }

  const rows: ScorerRow[] = [];
  for (const entry of accByJugador.values()) {
    if (entry.puntos <= 0) continue;
    const pj = entry.partidoIds.size;
    if (pj === 0) continue;

    const plantel = plantelByJugador.get(entry.jugador_id);
    const equipo = equipoMap.get(entry.equipo_id);
    const inscripcion = inscripcionByEquipo.get(entry.equipo_id);

    rows.push({
      posicion: 0,
      jugador_id: entry.jugador_id,
      nombre_completo: plantel?.nombre_completo ?? 'Jugador',
      dorsal: plantel?.dorsal ?? null,
      es_confederado: plantel?.es_confederado ?? false,
      equipo_id: entry.equipo_id,
      inscripcion_id: inscripcion?.id ?? plantel?.inscripcion_equipo_id ?? null,
      equipo_nombre: equipo?.nombre ?? 'Equipo',
      equipo_nombre_corto: equipo?.nombre_corto ?? 'EQ',
      equipo_color: equipo?.color_primario ?? '#334155',
      equipo_escudo_url: equipo?.escudo_url ?? null,
      pj,
      puntos: entry.puntos,
      promedio: Number((entry.puntos / pj).toFixed(1)),
    });
  }

  rows.sort((a, b) => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;
    if (b.promedio !== a.promedio) return b.promedio - a.promedio;
    if (a.pj !== b.pj) return a.pj - b.pj;
    return a.nombre_completo.localeCompare(b.nombre_completo, 'es');
  });

  return rows.map((row, index) => ({
    ...row,
    posicion: index + 1,
  }));
}
