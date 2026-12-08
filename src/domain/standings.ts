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

/**
 * Resolves ties among teams sharing the exact same PTS, DIF, and PF by computing
 * a deterministic head-to-head mini-table over their mutual completed regular matches
 * (direct PTS desc -> direct DIF desc -> direct PF desc -> alphabetical team name asc).
 */
function resolveHeadToHeadGroup(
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

  return [...tiedRows].sort((a, b) => {
    const ma = miniById.get(a.inscripcion_id)!;
    const mb = miniById.get(b.inscripcion_id)!;
    if (mb.pts !== ma.pts) return mb.pts - ma.pts;
    if (mb.dif !== ma.dif) return mb.dif - ma.dif;
    if (mb.pf !== ma.pf) return mb.pf - ma.pf;
    return a.equipo_nombre.localeCompare(b.equipo_nombre, 'es');
  });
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
    if (match.puntos_local === null || match.puntos_visitante === null) continue;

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

  // Primary criteria per BUSINESS_RULES.md:
  // 1) PTS desc, 2) DIF desc, 3) PF desc
  computed.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.dif !== a.dif) return b.dif - a.dif;
    if (b.pf !== a.pf) return b.pf - a.pf;
    return a.equipo_nombre.localeCompare(b.equipo_nombre, 'es');
  });

  // 4) Head-to-Head tie-breaker within groups tied on PTS, DIF, and PF
  const resolved: MutableStandingRow[] = [];
  let idx = 0;
  while (idx < computed.length) {
    let end = idx + 1;
    while (
      end < computed.length &&
      computed[end].pts === computed[idx].pts &&
      computed[end].dif === computed[idx].dif &&
      computed[end].pf === computed[idx].pf
    ) {
      end += 1;
    }
    const group = computed.slice(idx, end);
    resolved.push(...resolveHeadToHeadGroup(group, computableMatches, scoring));
    idx = end;
  }

  return resolved.map((row, positionIndex) => ({
    ...row,
    posicion: positionIndex + 1,
  }));
}
