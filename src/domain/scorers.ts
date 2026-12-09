import type {
  Equipo,
  InscripcionEquipo,
  LeaderMode,
  LeaderRow,
  LeaderStatKey,
  Partido,
  PublicStatLine,
} from './types';

export const MAX_PLAYER_MATCH_POINTS = 200;

export interface LeaderStatMeta {
  key: LeaderStatKey;
  label: string;
  shortLabel: string;
  avgLabel: string;
  min: number;
  max: number;
  includeZeroAndNegative: boolean;
}

export const LEADER_STAT_KEYS: LeaderStatKey[] = [
  'puntos',
  'rebotes',
  'asistencias',
  'robos',
  'tapones',
  'valoracion',
];

export const LEADER_STAT_CONFIG: Record<LeaderStatKey, LeaderStatMeta> = {
  puntos: {
    key: 'puntos',
    label: 'Puntos',
    shortLabel: 'PTS',
    avgLabel: 'PPP',
    min: 0,
    max: 200,
    includeZeroAndNegative: false,
  },
  rebotes: {
    key: 'rebotes',
    label: 'Rebotes',
    shortLabel: 'REB',
    avgLabel: 'RPP',
    min: 0,
    max: 100,
    includeZeroAndNegative: false,
  },
  asistencias: {
    key: 'asistencias',
    label: 'Asistencias',
    shortLabel: 'AST',
    avgLabel: 'APP',
    min: 0,
    max: 100,
    includeZeroAndNegative: false,
  },
  robos: {
    key: 'robos',
    label: 'Robos',
    shortLabel: 'ROB',
    avgLabel: 'ROPP',
    min: 0,
    max: 100,
    includeZeroAndNegative: false,
  },
  tapones: {
    key: 'tapones',
    label: 'Tapones',
    shortLabel: 'TAP',
    avgLabel: 'TPP',
    min: 0,
    max: 100,
    includeZeroAndNegative: false,
  },
  valoracion: {
    key: 'valoracion',
    label: 'Valoración',
    shortLabel: 'VAL',
    avgLabel: 'VPP',
    min: -50,
    max: 200,
    includeZeroAndNegative: true,
  },
};

export function makeEstadisticaPartidoId(partidoId: string, jugadorId: string): string {
  return `${partidoId}__${jugadorId}`;
}

export function isValidPlayerStatValue(statKey: LeaderStatKey, value: number): boolean {
  const meta = LEADER_STAT_CONFIG[statKey];
  return Number.isInteger(value) && value >= meta.min && value <= meta.max;
}

export function isValidPlayerPoints(puntos: number): boolean {
  return isValidPlayerStatValue('puntos', puntos);
}

export function isValidPlayerStatLine(
  stats: Pick<
    PublicStatLine,
    'puntos' | 'rebotes' | 'asistencias' | 'robos' | 'tapones' | 'valoracion'
  >
): boolean {
  return LEADER_STAT_KEYS.every((key) => isValidPlayerStatValue(key, stats[key]));
}

export interface CalculateLeadersParams {
  partidosStats: Record<string, PublicStatLine[]>;
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
  categoriaId: string;
  statKey?: LeaderStatKey;
  mode?: LeaderMode;
}

/**
 * Computes the category "Líderes" leaderboard strictly from precomputed
 * `public_stats/{categoriaId}` + public snapshot (`partidos`, `equipos`, `inscripciones`),
 * with zero reads of `planteles_jugadores`, `estadisticas_partido`, or `jugadores`.
 *
 * - Counts only stats belonging to `categoriaId` and `finalizado` matches.
 * - Excludes players with total === 0 for puntos/rebotes/asistencias/robos/tapones,
 *   EXCEPT in `valoracion`, where every player who played (>= 1 match) is included.
 * - Sorts by: selected metric DESC -> other metric DESC -> PJ ASC -> Name ASC.
 */
export function calculateLeadersLeaderboard({
  partidosStats,
  equipos,
  inscripciones,
  partidos,
  categoriaId,
  statKey = 'puntos',
  mode = 'total',
}: CalculateLeadersParams): LeaderRow[] {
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
      rebotes: number;
      asistencias: number;
      robos: number;
      tapones: number;
      valoracion: number;
    }
  >();

  for (const [partidoId, lines] of Object.entries(partidosStats)) {
    if (!finishedPartidoIds.has(partidoId)) continue;
    if (!Array.isArray(lines)) continue;

    for (const rawLine of lines) {
      const normalized = {
        puntos: rawLine.puntos ?? 0,
        rebotes: rawLine.rebotes ?? 0,
        asistencias: rawLine.asistencias ?? 0,
        robos: rawLine.robos ?? 0,
        tapones: rawLine.tapones ?? 0,
        valoracion: rawLine.valoracion ?? 0,
      };
      if (!isValidPlayerStatLine(normalized)) continue;

      let entry = accByJugador.get(rawLine.jugador_id);
      if (!entry) {
        entry = {
          jugador_id: rawLine.jugador_id,
          nombre_completo: rawLine.nombre_completo || 'Jugador',
          dorsal: rawLine.dorsal ?? null,
          equipo_id: rawLine.equipo_id,
          partidoIds: new Set<string>(),
          puntos: 0,
          rebotes: 0,
          asistencias: 0,
          robos: 0,
          tapones: 0,
          valoracion: 0,
        };
        accByJugador.set(rawLine.jugador_id, entry);
      }

      if (!entry.partidoIds.has(partidoId)) {
        entry.partidoIds.add(partidoId);
        entry.puntos += normalized.puntos;
        entry.rebotes += normalized.rebotes;
        entry.asistencias += normalized.asistencias;
        entry.robos += normalized.robos;
        entry.tapones += normalized.tapones;
        entry.valoracion += normalized.valoracion;
        entry.equipo_id = rawLine.equipo_id;
        if (rawLine.nombre_completo) {
          entry.nombre_completo = rawLine.nombre_completo;
        }
        if (rawLine.dorsal !== null && rawLine.dorsal !== undefined) {
          entry.dorsal = rawLine.dorsal;
        }
      }
    }
  }

  const statMeta = LEADER_STAT_CONFIG[statKey];
  const rows: LeaderRow[] = [];

  for (const entry of accByJugador.values()) {
    const pj = entry.partidoIds.size;
    if (pj === 0) continue;

    const selectedTotal = entry[statKey];
    if (!statMeta.includeZeroAndNegative && selectedTotal <= 0) continue;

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
      rebotes: entry.rebotes,
      asistencias: entry.asistencias,
      robos: entry.robos,
      tapones: entry.tapones,
      valoracion: entry.valoracion,
      total: selectedTotal,
      promedio: Number((selectedTotal / pj).toFixed(1)),
    });
  }

  rows.sort((a, b) => {
    const primaryA = mode === 'promedio' ? a.promedio : a.total;
    const primaryB = mode === 'promedio' ? b.promedio : b.total;
    if (primaryB !== primaryA) return primaryB - primaryA;

    const secondaryA = mode === 'promedio' ? a.total : a.promedio;
    const secondaryB = mode === 'promedio' ? b.total : b.promedio;
    if (secondaryB !== secondaryA) return secondaryB - secondaryA;

    if (a.pj !== b.pj) return a.pj - b.pj;
    return a.nombre_completo.localeCompare(b.nombre_completo, 'es');
  });

  return rows.map((row, index) => ({
    ...row,
    posicion: index + 1,
  }));
}

// Backwards-compatible alias for points-total leaderboard
export function calculateScorersLeaderboard(params: CalculateLeadersParams): LeaderRow[] {
  return calculateLeadersLeaderboard({ ...params, statKey: 'puntos', mode: 'total' });
}

export interface TeamBoxscoreTotals {
  puntos: number;
  rebotes: number;
  asistencias: number;
  robos: number;
  tapones: number;
  valoracion: number;
}

export interface MatchBoxscoreTeam {
  rows: PublicStatLine[];
  totals: TeamBoxscoreTotals;
}

export function buildMatchBoxscore(params: {
  lines: PublicStatLine[];
  localEquipoId: string;
  visitanteEquipoId: string;
}): { local: MatchBoxscoreTeam; visitante: MatchBoxscoreTeam } {
  const sortRows = (a: PublicStatLine, b: PublicStatLine): number => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;
    if (b.valoracion !== a.valoracion) return b.valoracion - a.valoracion;
    const da = a.dorsal ?? 999;
    const db = b.dorsal ?? 999;
    if (da !== db) return da - db;
    return a.nombre_completo.localeCompare(b.nombre_completo, 'es');
  };

  const sumRows = (rows: PublicStatLine[]): TeamBoxscoreTotals =>
    rows.reduce(
      (acc, r) => ({
        puntos: acc.puntos + r.puntos,
        rebotes: acc.rebotes + r.rebotes,
        asistencias: acc.asistencias + r.asistencias,
        robos: acc.robos + r.robos,
        tapones: acc.tapones + r.tapones,
        valoracion: acc.valoracion + r.valoracion,
      }),
      { puntos: 0, rebotes: 0, asistencias: 0, robos: 0, tapones: 0, valoracion: 0 }
    );

  const localRows = params.lines
    .filter((l) => l.equipo_id === params.localEquipoId)
    .sort(sortRows);
  const visitanteRows = params.lines
    .filter((l) => l.equipo_id === params.visitanteEquipoId)
    .sort(sortRows);

  return {
    local: { rows: localRows, totals: sumRows(localRows) },
    visitante: { rows: visitanteRows, totals: sumRows(visitanteRows) },
  };
}
