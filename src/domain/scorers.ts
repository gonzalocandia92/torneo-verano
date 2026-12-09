import type {
  Equipo,
  InscripcionEquipo,
  Partido,
  PublicStatLine,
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
  partidosStats: Record<string, PublicStatLine[]>;
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
  categoriaId: string;
}

/**
 * Computes the category Goleadores (top scorers) leaderboard strictly from the
 * precomputed `public_stats/{categoriaId}` document + public snapshot (`partidos`,
 * `equipos`, `inscripciones`), with zero reads of `planteles_jugadores` or `jugadores`.
 *
 * - Counts only stats belonging to `categoriaId` and `finalizado` matches.
 * - Counts distinct matches (`pj`) per player, including 0-point games if recorded.
 * - Excludes players with 0 total points from the leaderboard output.
 * - Sorts by: Total Points DESC -> Average (PPG) DESC -> Games Played ASC -> Name ASC.
 */
export function calculateScorersLeaderboard({
  partidosStats,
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
      nombre_completo: string;
      dorsal: number | null;
      equipo_id: string;
      partidoIds: Set<string>;
      puntos: number;
    }
  >();

  for (const [partidoId, lines] of Object.entries(partidosStats)) {
    if (!finishedPartidoIds.has(partidoId)) continue;
    if (!Array.isArray(lines)) continue;

    for (const line of lines) {
      if (!isValidPlayerPoints(line.puntos)) continue;

      let entry = accByJugador.get(line.jugador_id);
      if (!entry) {
        entry = {
          jugador_id: line.jugador_id,
          nombre_completo: line.nombre_completo || 'Jugador',
          dorsal: line.dorsal ?? null,
          equipo_id: line.equipo_id,
          partidoIds: new Set<string>(),
          puntos: 0,
        };
        accByJugador.set(line.jugador_id, entry);
      }

      if (!entry.partidoIds.has(partidoId)) {
        entry.partidoIds.add(partidoId);
        entry.puntos += line.puntos;
        entry.equipo_id = line.equipo_id;
        if (line.nombre_completo) {
          entry.nombre_completo = line.nombre_completo;
        }
        if (line.dorsal !== null && line.dorsal !== undefined) {
          entry.dorsal = line.dorsal;
        }
      }
    }
  }

  const rows: ScorerRow[] = [];
  for (const entry of accByJugador.values()) {
    if (entry.puntos <= 0) continue;
    const pj = entry.partidoIds.size;
    if (pj === 0) continue;

    const equipo = equipoMap.get(entry.equipo_id);
    const inscripcion = inscripcionByEquipo.get(entry.equipo_id);

    rows.push({
      posicion: 0,
      jugador_id: entry.jugador_id,
      nombre_completo: entry.nombre_completo,
      dorsal: entry.dorsal,
      es_confederado: false,
      equipo_id: entry.equipo_id,
      inscripcion_id: inscripcion?.id ?? null,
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
