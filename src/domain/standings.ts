import type { Equipo, InscripcionEquipo, Partido, StandingRow, Torneo } from './types';

export type ScoringConfig = Pick<Torneo, 'pts_victoria' | 'pts_derrota' | 'pts_wo'>;

const COMPUTABLE_STATES = new Set(['finalizado', 'wo_local', 'wo_visitante']);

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

  const rowsByInscripcion = new Map<string, Omit<StandingRow, 'posicion'>>();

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

  for (const match of partidos) {
    if (match.categoria_id !== categoriaId) continue;
    if (match.fase !== 'regular') continue;
    if (zonaId && match.zona_id !== zonaId) continue;
    if (!COMPUTABLE_STATES.has(match.estado)) continue;
    if (match.puntos_local === null || match.puntos_visitante === null) continue;

    const localRow = rowsByInscripcion.get(match.local_id);
    const visitRow = rowsByInscripcion.get(match.visitante_id);
    if (!localRow || !visitRow) continue;

    const pl = match.puntos_local;
    const pv = match.puntos_visitante;

    localRow.pj += 1;
    visitRow.pj += 1;
    localRow.pf += pl;
    localRow.pc += pv;
    visitRow.pf += pv;
    visitRow.pc += pl;

    if (match.estado === 'wo_local') {
      localRow.pg += 1;
      localRow.pts += scoring.pts_victoria;
      visitRow.pp += 1;
      visitRow.pts += scoring.pts_wo;
    } else if (match.estado === 'wo_visitante') {
      visitRow.pg += 1;
      visitRow.pts += scoring.pts_victoria;
      localRow.pp += 1;
      localRow.pts += scoring.pts_wo;
    } else {
      // finalizado
      if (pl > pv) {
        localRow.pg += 1;
        localRow.pts += scoring.pts_victoria;
        visitRow.pp += 1;
        visitRow.pts += scoring.pts_derrota;
      } else if (pv > pl) {
        visitRow.pg += 1;
        visitRow.pts += scoring.pts_victoria;
        localRow.pp += 1;
        localRow.pts += scoring.pts_derrota;
      }
    }
  }

  const computed = Array.from(rowsByInscripcion.values()).map((row) => ({
    ...row,
    dif: row.pf - row.pc,
  }));

  // FIBA tie-breakers: 1) PTS desc, 2) DIF desc, 3) PF desc, 4) name asc
  computed.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.dif !== a.dif) return b.dif - a.dif;
    if (b.pf !== a.pf) return b.pf - a.pf;
    return a.equipo_nombre.localeCompare(b.equipo_nombre, 'es');
  });

  return computed.map((row, idx) => ({
    ...row,
    posicion: idx + 1,
  }));
}
