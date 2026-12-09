import type { Equipo, InscripcionEquipo, Partido, StandingRow, Torneo } from './types';

export type ScoringConfig = Pick<Torneo, 'pts_victoria' | 'pts_derrota' | 'pts_wo'>;

const COMPUTABLE_STATES = new Set(['finalizado', 'wo_local', 'wo_visitante']);

type MutableStandingRow = Omit<StandingRow, 'posicion'>;

interface MiniStats {
  pts: number;
  pf: number;
  pc: number;
  dif: number;
}

function applyMatchToStats(
  localStats: { pj?: number; pg?: number; pp?: number; pf: number; pc: number; pts: number },
  visitStats: { pj?: number; pg?: number; pp?: number; pf: number; pc: number; pts: number },
  match: Partido,
  scoring: ScoringConfig
): void {
  const pl = match.puntos_local!;
  const pv = match.puntos_visitante!;

  if (localStats.pj !== undefined) localStats.pj += 1;
  if (visitStats.pj !== undefined) visitStats.pj += 1;
  localStats.pf += pl;
  localStats.pc += pv;
  visitStats.pf += pv;
  visitStats.pc += pl;

  if (match.estado === 'wo_local') {
    if (localStats.pg !== undefined) localStats.pg += 1;
    localStats.pts += scoring.pts_victoria;
    if (visitStats.pp !== undefined) visitStats.pp += 1;
    visitStats.pts += scoring.pts_wo;
  } else if (match.estado === 'wo_visitante') {
    if (visitStats.pg !== undefined) visitStats.pg += 1;
    visitStats.pts += scoring.pts_victoria;
    if (localStats.pp !== undefined) localStats.pp += 1;
    localStats.pts += scoring.pts_wo;
  } else {
    // finalizado (basketball never ties)
    if (pl > pv) {
      if (localStats.pg !== undefined) localStats.pg += 1;
      localStats.pts += scoring.pts_victoria;
      if (visitStats.pp !== undefined) visitStats.pp += 1;
      visitStats.pts += scoring.pts_derrota;
    } else if (pv > pl) {
      if (visitStats.pg !== undefined) visitStats.pg += 1;
      visitStats.pts += scoring.pts_victoria;
      if (localStats.pp !== undefined) localStats.pp += 1;
      localStats.pts += scoring.pts_derrota;
    }
  }
}

function compareByGeneralFallback(a: MutableStandingRow, b: MutableStandingRow): number {
  if (b.dif !== a.dif) return b.dif - a.dif;
  if (b.pf !== a.pf) return b.pf - a.pf;
  return a.equipo_nombre.localeCompare(b.equipo_nombre, 'es');
}

/**
 * Recursive FIBA tie-breaker for a group of teams tied on general PTS (or within a subgroup):
 * 1. Build a mini-table using ONLY regular-season matches played among teams in `tiedRows` (including W.O.).
 * 2. Order by mini PTS DESC -> mini DIF DESC -> mini PF DESC.
 * 3. Partition into subgroups sharing identical (mini PTS, mini DIF, mini PF).
 * 4. If partitioned into >= 2 smaller subgroups, recursively apply this function to any subgroup of size >= 2
 *    using a fresh mini-table of only that subgroup's mutual matches.
 * 5. If the group cannot be split further (identical mini-table metrics or no mutual games played),
 *    resolve deterministically by general DIF DESC -> general PF DESC -> alphabetical name ASC.
 */
function resolveFibaTiedGroup(
  tiedRows: MutableStandingRow[],
  computableMatches: Partido[],
  scoring: ScoringConfig
): MutableStandingRow[] {
  if (tiedRows.length <= 1) return tiedRows;

  const tiedIds = new Set(tiedRows.map((r) => r.inscripcion_id));
  const miniById = new Map<string, MiniStats>();
  for (const row of tiedRows) {
    miniById.set(row.inscripcion_id, { pts: 0, pf: 0, pc: 0, dif: 0 });
  }

  for (const match of computableMatches) {
    if (!tiedIds.has(match.local_id) || !tiedIds.has(match.visitante_id)) continue;
    const localMini = miniById.get(match.local_id);
    const visitMini = miniById.get(match.visitante_id);
    if (!localMini || !visitMini) continue;
    applyMatchToStats(localMini, visitMini, match, scoring);
  }

  for (const stats of miniById.values()) {
    stats.dif = stats.pf - stats.pc;
  }

  const orderedByMini = [...tiedRows].sort((a, b) => {
    const ma = miniById.get(a.inscripcion_id)!;
    const mb = miniById.get(b.inscripcion_id)!;
    if (mb.pts !== ma.pts) return mb.pts - ma.pts;
    if (mb.dif !== ma.dif) return mb.dif - ma.dif;
    if (mb.pf !== ma.pf) return mb.pf - ma.pf;
    return compareByGeneralFallback(a, b);
  });

  // Partition into subgroups with identical (mini.pts, mini.dif, mini.pf)
  const subgroups: MutableStandingRow[][] = [];
  let idx = 0;
  while (idx < orderedByMini.length) {
    const refMini = miniById.get(orderedByMini[idx].inscripcion_id)!;
    let end = idx + 1;
    while (end < orderedByMini.length) {
      const currMini = miniById.get(orderedByMini[end].inscripcion_id)!;
      if (
        currMini.pts === refMini.pts &&
        currMini.dif === refMini.dif &&
        currMini.pf === refMini.pf
      ) {
        end += 1;
      } else {
        break;
      }
    }
    subgroups.push(orderedByMini.slice(idx, end));
    idx = end;
  }

  // Base case: mini-table could not split the group at all -> fallback to general DIF -> PF -> alphabetical
  if (subgroups.length === 1) {
    return [...tiedRows].sort(compareByGeneralFallback);
  }

  // Recursive step: re-apply FIBA mini-table independently to any remaining tied subgroup
  const resolved: MutableStandingRow[] = [];
  for (const subgroup of subgroups) {
    if (subgroup.length <= 1) {
      resolved.push(...subgroup);
    } else {
      resolved.push(...resolveFibaTiedGroup(subgroup, computableMatches, scoring));
    }
  }
  return resolved;
}

export function calculateStandings(params: {
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  partidos: Partido[];
  scoring: ScoringConfig;
  categoriaId: string;
  zonaId?: string | null;
}): StandingRow[] {
  const { inscripciones, equipos, partidos, scoring, categoriaId, zonaId } = params;
  const equipoMap = new Map(equipos.map((e) => [e.id, e]));

  const relevantInscripciones = inscripciones.filter((ins) => {
    if (ins.categoria_id !== categoriaId) return false;
    if (ins.estado !== 'aprobado') return false;
    if (zonaId && ins.zona_id !== zonaId) return false;
    return true;
  });

  const rowsByInscripcion = new Map<string, MutableStandingRow>();

  for (const ins of relevantInscripciones) {
    const equipo = equipoMap.get(ins.equipo_id);
    if (!equipo) continue;
    rowsByInscripcion.set(ins.id, {
      inscripcion_id: ins.id,
      equipo_id: equipo.id,
      equipo_nombre: equipo.nombre,
      equipo_nombre_corto: equipo.nombre_corto,
      equipo_color: equipo.color_primario,
      equipo_escudo_url: equipo.escudo_url,
      pj: 0,
      pg: 0,
      pp: 0,
      pf: 0,
      pc: 0,
      dif: 0,
      pts: 0,
    });
  }

  const computableMatches: Partido[] = [];

  for (const match of partidos) {
    if (match.categoria_id !== categoriaId) continue;
    if (match.fase !== 'regular') continue;
    if (zonaId && match.zona_id !== zonaId) continue;
    if (!COMPUTABLE_STATES.has(match.estado)) continue;
    if (match.puntos_local == null || match.puntos_visitante == null) continue;

    const localRow = rowsByInscripcion.get(match.local_id);
    const visitRow = rowsByInscripcion.get(match.visitante_id);
    if (!localRow || !visitRow) continue;

    computableMatches.push(match);
    applyMatchToStats(localRow, visitRow, match, scoring);
  }

  const computed: MutableStandingRow[] = Array.from(rowsByInscripcion.values()).map((row) => ({
    ...row,
    dif: row.pf - row.pc,
  }));

  // 1. Primary ordering: general PTS descending
  computed.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    return compareByGeneralFallback(a, b);
  });

  // 2. Group teams sharing identical general PTS and apply recursive FIBA tie-breaker
  const resolved: MutableStandingRow[] = [];
  let idx = 0;
  while (idx < computed.length) {
    let end = idx + 1;
    while (end < computed.length && computed[end].pts === computed[idx].pts) {
      end += 1;
    }
    const ptsGroup = computed.slice(idx, end);
    resolved.push(...resolveFibaTiedGroup(ptsGroup, computableMatches, scoring));
    idx = end;
  }

  return resolved.map((row, positionIndex) => ({
    ...row,
    posicion: positionIndex + 1,
  }));
}
