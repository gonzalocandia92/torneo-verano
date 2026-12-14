import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStandings } from './standings';
import { buildSeedDataset } from './seedData';
import { buildMatchSheetTeamData } from './matchSheet';
import {
  COPA_PLAYOFF_IDS,
  buildPlayoffBracket,
  checkPlayoffSlotConflict,
  formatPartidoFaseLabel,
  getPlayoffWinnerId,
  isValidCopaId,
  isValidCopaNombre,
  isValidOrdenLlave,
  makePlayoffPartidoId,
} from './playoffs';
import {
  buildMatchBoxscore,
  calculateLeadersLeaderboard,
  calculateScorersLeaderboard,
  isValidPlayerPoints,
  isValidPlayerStatValue,
} from './scorers';
import {
  buildThemeCssVariables,
  getAccessibleTextColorOnWhite,
  getContrastRatio,
  getContrastTextColor,
  resolveTemaVisual,
} from './theme';
import {
  formatArgentinaUpcomingLabel,
  getArgentinaDateKeyWithOffset,
  getArgentinaNowParts,
  parseArgentinaFechaHora,
  selectUpcomingMatches,
} from './upcoming';
import {
  buildPublicEquiposMap,
  buildPublicIndexMap,
  buildPublicStatsPayload,
  buildPublicTorneoPayload,
  publicDocsToSnapshot,
} from './publicSnapshots';
import {
  checkRosterDniConflict,
  deriveJugadorIdFromDni,
  formatDeadlineDateTime,
  formatNombreCompleto,
  formatParciales,
  fromDatetimeLocalValue,
  getSuggestedWoScore,
  isRosterDeadlinePassed,
  isSafeHttpUrl,
  isValidDni,
  isValidDorsal,
  isValidEmailKey,
  isValidJugadorId,
  normalizeDni,
  normalizeEmailKey,
  selectDefaultTournament,
  slugify,
  toDatetimeLocalValue,
  validateMatchResult,
} from './validation';
import { DEFAULT_TEMA_VISUAL, type Equipo, type InscripcionEquipo, type Partido, type Torneo } from './types';

function makeRegularMatch(
  id: string,
  catId: string,
  zonaId: string,
  localTeam: string,
  visitTeam: string,
  pl: number,
  pv: number,
  estado: 'finalizado' | 'wo_local' | 'wo_visitante' = 'finalizado'
): Partido {
  return {
    id,
    categoria_id: catId,
    zona_id: zonaId,
    fase: 'regular',
    copa_id: null,
    numero_fecha: 1,
    orden_llave: null,
    local_id: `${catId}__${localTeam}`,
    visitante_id: `${catId}__${visitTeam}`,
    fecha_hora: '2027-01-14T21:00:00',
    cancha: 'Cancha 1',
    estado,
    puntos_local: pl,
    puntos_visitante: pv,
    parciales_json: null,
    cuarto_actual: 4,
    faltas_equipo_local: 0,
    faltas_equipo_visitante: 0,
    tiempos_muertos_local: 0,
    tiempos_muertos_visitante: 0,
  };
}

function makeFixtureTeams(ids: Array<{ id: string; nombre: string; corto: string }>, catId: string, zonaId: string) {
  const equipos: Equipo[] = ids.map((t) => ({
    id: t.id,
    nombre: t.nombre,
    nombre_corto: t.corto,
    escudo_url: null,
    color_primario: '#1D4ED8',
    descripcion: null,
  }));
  const inscripciones: InscripcionEquipo[] = ids.map((t) => ({
    id: `${catId}__${t.id}`,
    categoria_id: catId,
    zona_id: zonaId,
    equipo_id: t.id,
    estado: 'aprobado',
    monto_inscripcion_pactado: 0,
  }));
  return { equipos, inscripciones };
}

const STANDARD_SCORING = { pts_victoria: 2, pts_derrota: 1, pts_wo: 0 };

test('SEED_DATA standings: Zona A computes 2-1-0 points and Zona B resolves 3-way tie via mini-table', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const zonaAId = seed.zonas[0].id;
  const zonaBId = seed.zonas[1].id;

  const rowsA = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });

  assert.equal(rowsA.length, 4);
  assert.equal(rowsA[0].equipo_nombre_corto, 'REG');
  assert.equal(rowsA[0].pts, 2);
  assert.equal(rowsA[0].dif, 6);
  assert.equal(rowsA[1].equipo_nombre_corto, 'VSM');
  assert.equal(rowsA[1].pts, 2);
  assert.equal(rowsA[1].dif, 5);
  assert.equal(rowsA[2].equipo_nombre_corto, 'SAR');
  assert.equal(rowsA[2].pts, 1);
  assert.equal(rowsA[3].equipo_nombre_corto, 'HIN');
  assert.equal(rowsA[3].pts, 1);

  // Zona B seed has ATN, UNS, NAU all at 3 pts:
  // ATN 78-70 UNS (+8), UNS 74-70 NAU (+4), NAU 72-70 ATN (+2)
  // Mini-table DIF: ATN (+6) > NAU (-2) > UNS (-4)
  const rowsB = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaBId,
  });
  assert.deepEqual(
    rowsB.map((r) => r.equipo_nombre_corto),
    ['ATN', 'NAU', 'UNS', 'EST']
  );
});

test('Re-calculating standings after editing a finished match or switching to W.O. / programado never drifts', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const zonaAId = seed.zonas[0].id;

  // 1. Invert finished match score
  const invertedPartidos: Partido[] = seed.partidos.map((p) =>
    p.id === 'partido_f1_reg_hin'
      ? { ...p, puntos_local: 68, puntos_visitante: 75 }
      : p
  );

  const invertedRows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: invertedPartidos,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });

  const reg = invertedRows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const hin = invertedRows.find((r) => r.equipo_nombre_corto === 'HIN')!;
  assert.equal(reg.pts, 1);
  assert.equal(reg.dif, -7);
  assert.equal(hin.pts, 2);
  assert.equal(hin.dif, 7);

  // 2. Switch to wo_visitante (0-20): REG drops to 0 pts
  const woRows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos.map((p) =>
      p.id === 'partido_f1_reg_hin'
        ? { ...p, estado: 'wo_visitante', puntos_local: 0, puntos_visitante: 20 }
        : p
    ),
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });
  assert.equal(woRows.find((r) => r.equipo_nombre_corto === 'REG')!.pts, 0);
  assert.equal(woRows.find((r) => r.equipo_nombre_corto === 'HIN')!.pts, 2);

  // 3. Revert back to programado: both return to 0 PJ / 0 PTS
  const revertedRows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos.map((p) =>
      p.id === 'partido_f1_reg_hin'
        ? { ...p, estado: 'programado', puntos_local: null, puntos_visitante: null }
        : p
    ),
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });
  assert.equal(revertedRows.find((r) => r.equipo_nombre_corto === 'REG')!.pj, 0);
  assert.equal(revertedRows.find((r) => r.equipo_nombre_corto === 'HIN')!.pj, 0);
});

// -----------------------------------------------------------------------------
// Phase 2.2 Mandatory Recursive FIBA Tie-Breaker Unit Tests (All 6 Scenarios)
// -----------------------------------------------------------------------------
test('FIBA Tie-Breaker 1: 2-way tie resolved by direct head-to-head even when loser has better general DIF', () => {
  const catId = 'cat_fiba';
  const zonaId = 'z1';
  // Clean 2-way tie (2 games each):
  // C = 2W-0L (4 pts); B = 1W-1L (3 pts, beat A 71-70, lost to C 70-80, DIF -9);
  // A = 1W-1L (3 pts, beat D 100-60, lost to B 70-71, DIF +39); D = 0W-2L (2 pts).
  // A has +39 general DIF vs B's -9, yet B beat A directly -> B MUST rank #2 ahead of A (#3)!
  const four = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Alpha', corto: 'ALP' },
      { id: 'b', nombre: 'Zeta', corto: 'ZET' },
      { id: 'c', nombre: 'Champion', corto: 'CHP' },
      { id: 'd', nombre: 'Delta', corto: 'DEL' },
    ],
    catId,
    zonaId
  );
  const twoWayPartidos: Partido[] = [
    makeRegularMatch('g1', catId, zonaId, 'c', 'b', 80, 70), // C beats B (-10 for B)
    makeRegularMatch('g2', catId, zonaId, 'c', 'd', 80, 60), // C beats D (C = 4 pts)
    makeRegularMatch('g3', catId, zonaId, 'b', 'a', 71, 70), // B beats A (direct H2H!)
    makeRegularMatch('g4', catId, zonaId, 'a', 'd', 100, 60), // A crushes D (+40)
  ];

  const rows = calculateStandings({
    inscripciones: four.inscripciones,
    equipos: four.equipos,
    partidos: twoWayPartidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(
    rows.map((r) => r.equipo_nombre_corto),
    ['CHP', 'ZET', 'ALP', 'DEL']
  );
  assert.equal(rows[1].pts, 3);
  assert.equal(rows[2].pts, 3);
  assert.ok(rows[2].dif > rows[1].dif, 'ALP has higher general DIF, yet ZET wins on H2H');
});

test('FIBA Tie-Breaker 2: 3-way tie completely ordered by mini-table (mini PTS / mini DIF)', () => {
  const catId = 'cat_fiba3';
  const zonaId = 'z1';
  const { equipos, inscripciones } = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Equipo A', corto: 'EQA' },
      { id: 'b', nombre: 'Equipo B', corto: 'EQB' },
      { id: 'c', nombre: 'Equipo C', corto: 'EQC' },
      { id: 'd', nombre: 'Equipo D', corto: 'EQD' },
    ],
    catId,
    zonaId
  );

  // All of A, B, C finish with 5 pts overall (2W-1L); D finishes 3 pts (0W-3L) -> Wait: if A beats B & C and loses to D,
  // A=5, B beats C & D (5), C beats D & loses to A,B (4)... Let's make A,B,C all 5 pts with 5th team E or D beating A:
  // A beats B (80-70), A beats C (80-70), D beats A (75-70) -> A: 5 pts (mini vs B,C: 4 pts!)
  // B beats C (80-70), B beats D (75-70), B loses to A -> B: 5 pts (mini vs A,C: 3 pts!)
  // C loses to A, C loses to B, C beats D... wait C only has 4 pts then. Add E so C beats D & E, A loses to D & E:
  // Even simpler: 3-way tie at 3 pts among A, B, C (circular 1-1 each in mini-table, separated completely by mini DIF):
  // A beats B 85-70 (+15), B beats C 75-70 (+5), C beats A 72-70 (+2) -> mini DIF: A (+13), C (-3), B (-10)
  // Meanwhile vs D: B crushes D 120-50 (+70 general DIF!), C beats D 80-70, A beats D 71-70.
  // All 3 (A, B, C) have 5 pts. General DIF would rank B > C > A, but FIBA mini-table ranks A > C > B!
  const partidos: Partido[] = [
    makeRegularMatch('m1', catId, zonaId, 'a', 'b', 85, 70),
    makeRegularMatch('m2', catId, zonaId, 'b', 'c', 75, 70),
    makeRegularMatch('m3', catId, zonaId, 'c', 'a', 72, 70),
    makeRegularMatch('m4', catId, zonaId, 'b', 'd', 120, 50),
    makeRegularMatch('m5', catId, zonaId, 'c', 'd', 80, 70),
    makeRegularMatch('m6', catId, zonaId, 'a', 'd', 71, 70),
  ];

  const rows = calculateStandings({
    inscripciones,
    equipos,
    partidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(
    rows.map((r) => r.equipo_nombre_corto),
    ['EQA', 'EQC', 'EQB', 'EQD']
  );
  assert.equal(rows[0].pts, 5);
  assert.equal(rows[1].pts, 5);
  assert.equal(rows[2].pts, 5);
});

test('FIBA Tie-Breaker 3: circular 3-way tie (A>B>C>A with identical mini DIF & PF) falls back to general DIF', () => {
  const catId = 'cat_circ';
  const zonaId = 'z1';
  const { equipos, inscripciones } = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Equipo A', corto: 'EQA' },
      { id: 'b', nombre: 'Equipo B', corto: 'EQB' },
      { id: 'c', nombre: 'Equipo C', corto: 'EQC' },
      { id: 'd', nombre: 'Equipo D', corto: 'EQD' },
    ],
    catId,
    zonaId
  );

  // Exact symmetric circle: A 75-70 B, B 75-70 C, C 75-70 A -> all three have mini PTS=3, mini DIF=0, mini PF=145!
  // Vs D: C wins by +30, B wins by +15, A wins by +5 -> general DIF breaks the circle: C > B > A!
  const partidos: Partido[] = [
    makeRegularMatch('m1', catId, zonaId, 'a', 'b', 75, 70),
    makeRegularMatch('m2', catId, zonaId, 'b', 'c', 75, 70),
    makeRegularMatch('m3', catId, zonaId, 'c', 'a', 75, 70),
    makeRegularMatch('m4', catId, zonaId, 'c', 'd', 90, 60),
    makeRegularMatch('m5', catId, zonaId, 'b', 'd', 85, 70),
    makeRegularMatch('m6', catId, zonaId, 'a', 'd', 75, 70),
  ];

  const rows = calculateStandings({
    inscripciones,
    equipos,
    partidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(
    rows.map((r) => r.equipo_nombre_corto),
    ['EQC', 'EQB', 'EQA', 'EQD']
  );
});

test('FIBA Tie-Breaker 4: 4-way tie splits into a 2-team subgroup that recurses to direct H2H between them', () => {
  const catId = 'cat_fiba4';
  const zonaId = 'z1';
  const { equipos, inscripciones } = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Alpha', corto: 'EQA' },
      { id: 'b', nombre: 'Bravo', corto: 'EQB' },
      { id: 'c', nombre: 'Charlie', corto: 'EQC' },
      { id: 'd', nombre: 'Delta', corto: 'EQD' },
      { id: 'e', nombre: 'Echo', corto: 'EQE' },
      { id: 'f', nombre: 'Foxtrot', corto: 'EQF' },
    ],
    catId,
    zonaId
  );

  // Inside 4-team mini-table [A, B, C, D]:
  // - A beats B (75-70), A beats C (75-70), A beats D (80-60) => mini: 6 pts (#1!)
  // - B beats C (72-70), B loses to D (70-72), B loses to A (70-75) => mini: 4 pts, DIF -5, PF 212
  // - C beats D (72-70), C loses to B (70-72), C loses to A (70-75) => mini: 4 pts, DIF -5, PF 212
  // - D beats B (72-70), D loses to C (70-72), D loses to A (60-80) => mini: 4 pts, DIF -20 (#4!)
  // To make all 4 (A, B, C, D) finish with the EXACT SAME general PTS (8 pts across 5 games):
  // - A loses to E and F (6 + 1 + 1 = 8 pts)
  // - B beats E and F (4 + 2 + 2 = 8 pts; small wins +1 each -> general DIF -3)
  // - C beats E and F (4 + 2 + 2 = 8 pts; huge blowouts +40 each -> general DIF +75!)
  // - D beats E and F (4 + 2 + 2 = 8 pts)
  // Recursive FIBA MUST split [A, B, C, D] -> [A], [B, C], [D], then recurse on [B, C] where B beat C (72-70),
  // putting B (#2) ahead of C (#3) EVEN THOUGH C has +75 general DIF vs B's -3!
  const partidos: Partido[] = [
    makeRegularMatch('m1', catId, zonaId, 'a', 'b', 75, 70),
    makeRegularMatch('m2', catId, zonaId, 'a', 'c', 75, 70),
    makeRegularMatch('m3', catId, zonaId, 'a', 'd', 80, 60),
    makeRegularMatch('m4', catId, zonaId, 'b', 'c', 72, 70),
    makeRegularMatch('m5', catId, zonaId, 'd', 'b', 72, 70),
    makeRegularMatch('m6', catId, zonaId, 'c', 'd', 72, 70),
    // External matches against E and F to equalize general PTS = 8 for A, B, C, D (E & F stay below 8 pts)
    makeRegularMatch('m7', catId, zonaId, 'e', 'a', 72, 70),
    makeRegularMatch('m8', catId, zonaId, 'f', 'a', 72, 70),
    makeRegularMatch('m9', catId, zonaId, 'b', 'e', 71, 70),
    makeRegularMatch('m10', catId, zonaId, 'b', 'f', 71, 70),
    makeRegularMatch('m11', catId, zonaId, 'c', 'e', 110, 70),
    makeRegularMatch('m12', catId, zonaId, 'c', 'f', 110, 70),
    makeRegularMatch('m13', catId, zonaId, 'd', 'e', 71, 70),
    makeRegularMatch('m14', catId, zonaId, 'd', 'f', 71, 70),
  ];

  const rows = calculateStandings({
    inscripciones,
    equipos,
    partidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(
    rows.slice(0, 4).map((r) => r.equipo_nombre_corto),
    ['EQA', 'EQB', 'EQC', 'EQD']
  );
  assert.equal(rows[0].pts, 8);
  assert.equal(rows[1].pts, 8);
  assert.equal(rows[2].pts, 8);
  assert.equal(rows[3].pts, 8);
  assert.ok(rows[2].dif > rows[1].dif, 'EQC has far better general DIF, yet recursive H2H ranks EQB above EQC');
});

test('FIBA Tie-Breaker 5: tied teams that have not played each other fall back cleanly to general DIF -> PF -> alphabetical', () => {
  const catId = 'cat_no_h2h';
  const zonaId = 'z1';
  const { equipos, inscripciones } = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Zorro', corto: 'ZOR' },
      { id: 'b', nombre: 'Aguila', corto: 'AGU' },
      { id: 'c', nombre: 'Condor', corto: 'CON' },
      { id: 'd', nombre: 'Puma', corto: 'PUM' },
    ],
    catId,
    zonaId
  );

  // ZOR beats CON (85-70, +15), AGU beats PUM (75-70, +5). ZOR & AGU have 2 pts and never played each other.
  const partidos: Partido[] = [
    makeRegularMatch('m1', catId, zonaId, 'a', 'c', 85, 70),
    makeRegularMatch('m2', catId, zonaId, 'b', 'd', 75, 70),
  ];

  const rows = calculateStandings({
    inscripciones,
    equipos,
    partidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(
    rows.map((r) => r.equipo_nombre_corto),
    ['ZOR', 'AGU', 'PUM', 'CON']
  );
});

test('FIBA Tie-Breaker 6: W.O. inside mini-table awards 2-0 pts and resolves tie ahead of general DIF', () => {
  const catId = 'cat_wo_mini';
  const zonaId = 'z1';
  const { equipos, inscripciones } = makeFixtureTeams(
    [
      { id: 'a', nombre: 'Alpha', corto: 'ALP' },
      { id: 'b', nombre: 'Beta', corto: 'BET' },
      { id: 'c', nombre: 'Gamma', corto: 'GAM' },
    ],
    catId,
    zonaId
  );

  // ALP beats GAM (+50, 2 pts) and loses to BET by W.O. (0-20, 0 pts) -> ALP = 2 pts, general DIF +30
  // BET wins by W.O. over ALP (20-0, 2 pts) and has not played GAM yet -> BET = 2 pts, general DIF +20
  // Wait: let BET also lose to GAM by W.O. (0-20, 0 pts)? No, both at 2 pts works cleanly!
  const partidos: Partido[] = [
    makeRegularMatch('m1', catId, zonaId, 'a', 'c', 100, 50, 'finalizado'),
    makeRegularMatch('m2', catId, zonaId, 'b', 'a', 20, 0, 'wo_local'),
  ];

  const rows = calculateStandings({
    inscripciones,
    equipos,
    partidos,
    scoring: STANDARD_SCORING,
    categoriaId: catId,
    zonaId,
  });

  assert.equal(rows[0].equipo_nombre_corto, 'BET');
  assert.equal(rows[1].equipo_nombre_corto, 'ALP');
  assert.equal(rows[0].pts, 2);
  assert.equal(rows[1].pts, 2);
  assert.ok(rows[1].dif > rows[0].dif, 'ALP has higher general DIF, yet BET won W.O. in mini-table');
});

test('W.O. awards 2 pts to winner and 0 pts to absent team', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const zonaAId = seed.zonas[0].id;
  const withWo: Partido[] = seed.partidos.map((p) =>
    p.id === 'partido_f2_reg_sar'
      ? { ...p, estado: 'wo_local', puntos_local: 20, puntos_visitante: 0 }
      : p
  );

  const rows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: withWo,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });

  const reg = rows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const sar = rows.find((r) => r.equipo_nombre_corto === 'SAR')!;
  assert.equal(reg.pj, 2);
  assert.equal(reg.pts, 4);
  assert.equal(sar.pj, 2);
  assert.equal(sar.pts, 1);
});

test('Basketball match validation blocks ties on finalizado and enforces W.O. score direction', () => {
  const tie = validateMatchResult({
    estado: 'finalizado',
    puntos_local: 70,
    puntos_visitante: 70,
    parciales_json: null,
  });
  assert.equal(tie.valid, false);
  assert.match(tie.error ?? '', /empates/i);

  const badWoLocal = validateMatchResult({
    estado: 'wo_local',
    puntos_local: 0,
    puntos_visitante: 20,
    parciales_json: null,
  });
  assert.equal(badWoLocal.valid, false);

  const badWoVisit = validateMatchResult({
    estado: 'wo_visitante',
    puntos_local: 20,
    puntos_visitante: 0,
    parciales_json: null,
  });
  assert.equal(badWoVisit.valid, false);

  const validWin = validateMatchResult({
    estado: 'finalizado',
    puntos_local: 75,
    puntos_visitante: 68,
    parciales_json: { local: [20, 18, 19, 18], visitante: [15, 19, 17, 17] },
  });
  assert.equal(validWin.valid, true);

  assert.deepEqual(getSuggestedWoScore('wo_local'), { local: 20, visitante: 0 });
  assert.deepEqual(getSuggestedWoScore('wo_visitante'), { local: 0, visitante: 20 });
  assert.equal(getSuggestedWoScore('finalizado'), null);
});

test('DNI privacy: PBKDF2-HMAC-SHA256 IDs match all 11 seed players and public planteles never expose raw DNI', async () => {
  const seed = buildSeedDataset();
  const idA = await deriveJugadorIdFromDni('38.111.222');
  const idB = await deriveJugadorIdFromDni('38111222');

  assert.equal(idA, idB);
  assert.equal(isValidJugadorId(idA), true);
  assert.equal(idA.includes('38111222'), false);
  assert.equal(seed.jugadores.length, 11);

  const serializedPublicPlanteles = JSON.stringify(seed.planteles);
  for (const j of seed.jugadores) {
    assert.equal(isValidJugadorId(j.id), true);
    assert.equal(
      await deriveJugadorIdFromDni(j.dni),
      j.id,
      `Seed jugador ${j.dni} must match PBKDF2-HMAC-SHA256 derivation`
    );
    assert.equal(serializedPublicPlanteles.includes(j.dni), false);
    assert.equal(serializedPublicPlanteles.includes(j.fecha_nacimiento), false);
    if (j.telefono) {
      assert.equal(serializedPublicPlanteles.includes(j.telefono), false);
    }
  }

  assert.equal(seed.plantelesPrivado.length, seed.planteles.length);
  for (const p of seed.planteles) {
    assert.deepEqual(Object.keys(p).sort(), [
      'categoria_id',
      'dorsal',
      'es_confederado',
      'habilitado',
      'id',
      'inscripcion_equipo_id',
      'jugador_id',
      'nombre_completo',
    ]);
  }
});

test('DNI normalization, roster conflict detection, email keys, deadline, and URL safety', async () => {
  assert.equal(normalizeDni('38.111.222'), '38111222');
  assert.equal(isValidDni('38111222'), true);
  assert.equal(isValidDni('123'), false);
  assert.equal(isValidDorsal(0), true);
  assert.equal(isValidDorsal(99), true);
  assert.equal(isValidDorsal(100), false);
  assert.equal(slugify('Torneo de Verano 2027!'), 'torneo-de-verano-2027');
  assert.equal(formatNombreCompleto('  Lucas ', ' Fernández  '), 'Lucas Fernández');

  assert.equal(normalizeEmailKey('  Delegado.Club@Gmail.COM '), 'delegado.club@gmail.com');
  assert.equal(isValidEmailKey('delegado.club+1@gmail.com'), true);
  assert.equal(isValidEmailKey('not-an-email'), false);
  assert.equal(isValidEmailKey('UPPER@gmail.com'), false);

  const refNow = new Date('2027-01-15T12:00:00.000Z');
  assert.equal(isRosterDeadlinePassed(null, refNow), false);
  assert.equal(isRosterDeadlinePassed('2027-01-20T23:59:00.000Z', refNow), false);
  assert.equal(isRosterDeadlinePassed('2027-01-10T23:59:00.000Z', refNow), true);

  assert.equal(isSafeHttpUrl(null), true);
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('https://cdn.ligabase.app/escudo.png'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);

  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const conflict = await checkRosterDniConflict(
    seed.planteles,
    '38.111.222',
    `${catMascId}__eq_hindu`
  );
  assert.ok(conflict !== null);
  assert.equal(conflict.inscripcion_equipo_id, `${catMascId}__eq_regatas`);

  const sameTeam = await checkRosterDniConflict(
    seed.planteles,
    '38111222',
    `${catMascId}__eq_regatas`
  );
  assert.equal(sameTeam, null);

  assert.equal(
    formatParciales({ local: [18, 22, 19, 19], visitante: [20, 16, 18, 18] }),
    '18-20 | 22-16 | 19-18 | 19-18'
  );
});

test('selectDefaultTournament prefers most recent en_curso tournament', () => {
  const base = {
    fecha_limite_lista: null,
    pts_victoria: 2,
    pts_derrota: 1,
    pts_wo: 0,
    logo_url: null,
    max_jugadores_plantel: 20,
    tema_visual: DEFAULT_TEMA_VISUAL,
  };
  const torneos: Torneo[] = [
    { ...base, id: 't1', nombre: 'Clausura 2026', slug: 'clausura-2026', fecha_inicio: '2026-08-01', fecha_fin: '2026-12-01', estado: 'finalizado' },
    { ...base, id: 't2', nombre: 'Verano 2027', slug: 'verano-2027', fecha_inicio: '2027-01-14', fecha_fin: '2027-03-15', estado: 'en_curso' },
    { ...base, id: 't3', nombre: 'Apertura 2027', slug: 'apertura-2027', fecha_inicio: '2027-04-01', fecha_fin: '2027-07-01', estado: 'en_curso' },
  ];
  assert.equal(selectDefaultTournament(torneos)?.id, 't3');
});

test('Match Sheet builder: orders by dorsal, filters disabled players, counts CONF informatively, and guards DNI visibility', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const regatasInsId = `${catMascId}__eq_regatas`;
  const regatasEquipo = seed.equipos.find((e) => e.id === 'eq_regatas')!;
  const dniByJugadorId = new Map(seed.jugadores.map((j) => [j.id, j.dni]));

  const augmentedPlanteles = [
    ...seed.planteles,
    {
      id: `${catMascId}__jug_disabled_01`,
      inscripcion_equipo_id: regatasInsId,
      categoria_id: catMascId,
      jugador_id: 'jug_00000000000000000001',
      nombre_completo: 'Jugador Inhabilitado',
      dorsal: 1,
      es_confederado: true,
      habilitado: false,
    },
  ];

  const visibleSheet = buildMatchSheetTeamData({
    inscripcionId: regatasInsId,
    equipo: regatasEquipo,
    planteles: augmentedPlanteles,
    canViewDni: true,
    dniByJugadorId,
  });

  assert.equal(visibleSheet.disabledCount, 1);
  assert.deepEqual(
    visibleSheet.players.map((p) => p.dorsal),
    [4, 7, 9, 11, 15]
  );
  assert.equal(visibleSheet.confederadosCount, 4);
  assert.equal(visibleSheet.players.find((p) => p.dorsal === 4)!.dni, '38111222');

  const rivalSheet = buildMatchSheetTeamData({
    inscripcionId: regatasInsId,
    equipo: regatasEquipo,
    planteles: augmentedPlanteles,
    canViewDni: false,
    dniByJugadorId,
  });
  assert.ok(rivalSheet.players.every((p) => p.dni === null));
});

test('Playoffs NEVER affect regular-season standings (across Oro and Plata cups)', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const zonaAId = seed.zonas[0].id;

  const baseline = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });

  const playoffMatches: Partido[] = [
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catMascId, 'oro', 'semis', 1),
      zona_id: zonaAId,
      fase: 'semis',
      copa_id: 'oro',
      orden_llave: 1,
      local_id: `${catMascId}__eq_hindu`,
      visitante_id: `${catMascId}__eq_regatas`,
      estado: 'finalizado',
      puntos_local: 110,
      puntos_visitante: 40,
    },
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catMascId, 'plata', 'final', 1),
      zona_id: null,
      fase: 'final',
      copa_id: 'plata',
      orden_llave: 1,
      local_id: `${catMascId}__eq_sarmiento`,
      visitante_id: `${catMascId}__eq_vsm`,
      estado: 'wo_local',
      puntos_local: 20,
      puntos_visitante: 0,
    },
  ];

  const withPlayoffs = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: [...seed.partidos, ...playoffMatches],
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });

  assert.deepEqual(withPlayoffs, baseline);
});

test('Playoffs by Cup: fixed cup IDs, deterministic IDs per cup, Oro/Plata coexistence, and independent brackets', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const copas = seed.categorias[0].copas_playoff;

  assert.deepEqual([...COPA_PLAYOFF_IDS], ['oro', 'plata', 'bronce', 'playoffs']);
  assert.equal(isValidCopaId('oro'), true);
  assert.equal(isValidCopaId('plata'), true);
  assert.equal(isValidCopaId('bronce'), true);
  assert.equal(isValidCopaId('playoffs'), true);
  assert.equal(isValidCopaId('copa-oro-2'), false);
  assert.equal(isValidCopaId('estimulo'), false);
  assert.equal(isValidCopaId('UPPER'), false);
  assert.equal(isValidCopaNombre('Copa de Oro'), true);
  assert.equal(isValidCopaNombre(''), false);
  assert.equal(isValidCopaNombre('A'.repeat(31)), false);

  assert.equal(isValidOrdenLlave('regular', null), true);
  assert.equal(isValidOrdenLlave('regular', 1), false);
  assert.equal(isValidOrdenLlave('semis', 2), true);
  assert.equal(isValidOrdenLlave('semis', 3), false);

  const oroSemi1 = makePlayoffPartidoId(catMascId, 'oro', 'semis', 1);
  const plataSemi1 = makePlayoffPartidoId(catMascId, 'plata', 'semis', 1);
  assert.equal(oroSemi1, `playoff__${catMascId}__oro__semis__1`);
  assert.equal(plataSemi1, `playoff__${catMascId}__plata__semis__1`);
  assert.notEqual(oroSemi1, plataSemi1);

  // Conflict detection is scoped per cup!
  const mascPartidos = seed.partidos.filter((p) => p.categoria_id === catMascId);
  assert.equal(checkPlayoffSlotConflict(mascPartidos, 'oro', 'semis', 1)?.id, oroSemi1);
  assert.equal(checkPlayoffSlotConflict(mascPartidos, 'oro', 'semis', 2), null);
  assert.equal(checkPlayoffSlotConflict(mascPartidos, 'plata', 'semis', 1)?.id, plataSemi1);

  // Independent brackets for Oro and Plata
  const oroBracket = buildPlayoffBracket(mascPartidos, 'oro');
  const plataBracket = buildPlayoffBracket(mascPartidos, 'plata');
  assert.equal(oroBracket.hasPlayoffs, true);
  assert.equal(plataBracket.hasPlayoffs, true);
  assert.equal(oroBracket.rounds[0].slots[0].partido?.id, oroSemi1);
  assert.equal(plataBracket.rounds[0].slots[0].partido?.id, plataSemi1);

  // Labels include cup name when copasPlayoff map is provided
  const oroMatch = mascPartidos.find((p) => p.id === oroSemi1)!;
  assert.equal(formatPartidoFaseLabel(oroMatch, copas), 'Copa de Oro · Semifinales · Llave #1');
  assert.equal(getPlayoffWinnerId(oroMatch), null);
});

test('Leaders 6-stat leaderboard & Match Boxscore: supports Total/Promedio, negative Valoracion, and zero PII', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;

  assert.equal(isValidPlayerPoints(200), true);
  assert.equal(isValidPlayerPoints(201), false);
  assert.equal(isValidPlayerStatValue('rebotes', 100), true);
  assert.equal(isValidPlayerStatValue('rebotes', 101), false);
  assert.equal(isValidPlayerStatValue('valoracion', -50), true);
  assert.equal(isValidPlayerStatValue('valoracion', -51), false);
  assert.equal(isValidPlayerStatValue('valoracion', 200), true);

  const publicStats = buildPublicStatsPayload({
    categoriaId: catMascId,
    estadisticas: seed.estadisticas,
    planteles: seed.planteles,
  });

  // 1. Points leaderboard (Total)
  const ptsLeaders = calculateScorersLeaderboard({
    partidosStats: publicStats.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: seed.partidos,
    categoriaId: catMascId,
  });
  assert.equal(ptsLeaders[0].nombre_completo, 'Lucas Fernández');
  assert.equal(ptsLeaders[0].puntos, 22);

  // 2. Rebounds leaderboard
  const rebLeaders = calculateLeadersLeaderboard({
    partidosStats: publicStats.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: seed.partidos,
    categoriaId: catMascId,
    statKey: 'rebotes',
    mode: 'total',
  });
  assert.equal(rebLeaders[0].nombre_completo, 'Santiago Torres');
  assert.equal(rebLeaders[0].total, 11);

  // 3. Asistencias excludes Julián López (0 AST), whereas Valoración INCLUDES Julián López (-3 VAL)!
  const astLeaders = calculateLeadersLeaderboard({
    partidosStats: publicStats.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: seed.partidos,
    categoriaId: catMascId,
    statKey: 'asistencias',
    mode: 'total',
  });
  assert.equal(
    astLeaders.some((r) => r.nombre_completo === 'Julián López'),
    false,
    'Zero-assist player must be excluded from Asistencias'
  );

  const valLeaders = calculateLeadersLeaderboard({
    partidosStats: publicStats.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: seed.partidos,
    categoriaId: catMascId,
    statKey: 'valoracion',
    mode: 'total',
  });
  const julianVal = valLeaders.find((r) => r.nombre_completo === 'Julián López');
  assert.ok(julianVal, 'Player with negative Valoración MUST be included in Valoración leaderboard');
  assert.equal(julianVal.total, -3);
  assert.equal(valLeaders[valLeaders.length - 1].nombre_completo, 'Julián López');

  // 4. Match Boxscore splits local & visitante cleanly with totals
  const box = buildMatchBoxscore({
    lines: publicStats.partidos['partido_f1_reg_hin'] ?? [],
    localEquipoId: 'eq_regatas',
    visitanteEquipoId: 'eq_hindu',
  });
  assert.equal(box.local.rows.length, 4);
  assert.equal(box.visitante.rows.length, 2);
  assert.equal(box.local.rows[0].nombre_completo, 'Lucas Fernández');
  assert.equal(box.visitante.totals.valoracion, 19); // 22 + (-3)

  // Verify zero PII leaks
  const serialized = JSON.stringify({ publicStats, ptsLeaders, valLeaders, box });
  for (const j of seed.jugadores) {
    assert.equal(serialized.includes(j.dni), false);
  }
});

test('Upcoming Matches (Argentina timezone): selects 48h window first, falls back to next scheduled date, timezone-independent', () => {
  // Reference UTC instant: 2027-01-15T01:30:00Z => in Argentina (UTC-3) this is 2027-01-14 22:30:00!
  const refUtc = new Date('2027-01-15T01:30:00.000Z');
  const arNow = getArgentinaNowParts(refUtc);
  assert.equal(arNow.dateKey, '2027-01-14');
  assert.equal(arNow.hour, 22);
  assert.equal(arNow.minute, 30);
  assert.equal(getArgentinaDateKeyWithOffset(1, refUtc), '2027-01-15');

  const seed = buildSeedDataset(refUtc);
  const catMascId = seed.categorias[0].id;

  // Seed schedules tomorrow (2027-01-15 21:00 and 22:30 AR) -> within 48h!
  const within48h = selectUpcomingMatches(seed.partidos, catMascId, refUtc);
  assert.equal(within48h.mode, 'next_48h');
  assert.equal(within48h.matches.length, 2);
  assert.equal(within48h.matches[0].id, 'partido_f2_reg_sar');
  assert.equal(within48h.matches[1].id, 'partido_f2_hin_vsm');

  const label = formatArgentinaUpcomingLabel(within48h.matches[0].fecha_hora, refUtc);
  assert.equal(label.dayLabel, 'Mañana 15/01');
  assert.equal(label.timeLabel, '21:00 hs');

  // If no matches within 48h (e.g. only playoffs 10 days later), falls back to next scheduled date
  const farOnly = seed.partidos.filter((p) => p.fase !== 'regular');
  const fallbackNextDate = selectUpcomingMatches(farOnly, catMascId, refUtc);
  assert.equal(fallbackNextDate.mode, 'next_date');
  assert.equal(fallbackNextDate.matches.length, 2);
  assert.equal(fallbackNextDate.dateKey, '2027-01-24');

  // Empty if all matches finished
  const finishedOnly = seed.partidos.filter((p) => p.estado === 'finalizado');
  assert.equal(selectUpcomingMatches(finishedOnly, catMascId, refUtc).mode, 'empty');
});

test('Visual Theme contrast calculation picks readable foreground for dark and light backgrounds', () => {
  assert.equal(getContrastTextColor('#DC2626'), '#FFFFFF');
  assert.equal(getContrastTextColor('#1D4ED8'), '#FFFFFF');
  assert.equal(getContrastTextColor('#EAB308'), '#0F172A');
  assert.equal(getContrastTextColor('#FFFFFF'), '#0F172A');
  assert.equal(getContrastTextColor('#0F172A'), '#FFFFFF');

  const resolved = resolveTemaVisual({ color_primario: 'invalid' });
  assert.equal(resolved.color_primario, DEFAULT_TEMA_VISUAL.color_primario);

  const vars = buildThemeCssVariables(DEFAULT_TEMA_VISUAL);
  assert.equal(vars['--color-primario'], '#DC2626');
  assert.equal(vars['--color-primario-fg'], '#FFFFFF');
  assert.equal(vars['--color-acento-fg'], '#0F172A');
});

test('Public snapshots round-trip carries Phase 2.2 fields cleanly without PII or planteles', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const zonaAId = seed.zonas[0].id;

  const indexDoc = {
    torneos: buildPublicIndexMap(seed.torneos),
    actualizado_en: '2027-01-15T18:00:00.000Z',
  };
  const equiposDoc = {
    equipos: buildPublicEquiposMap(seed.equipos),
    actualizado_en: '2027-01-15T18:00:00.000Z',
  };
  const torneoDoc = {
    ...buildPublicTorneoPayload({
      torneo: seed.torneos[0],
      categorias: seed.categorias,
      zonas: seed.zonas,
      inscripciones: seed.inscripciones,
      partidos: seed.partidos,
    }),
    actualizado_en: '2027-01-15T18:05:00.000Z',
  };

  const snapshot = publicDocsToSnapshot({
    indexDoc,
    equiposDoc,
    torneoDocs: [torneoDoc],
  });

  assert.equal(snapshot.planteles.length, 0);
  assert.equal(snapshot.torneos[0].max_jugadores_plantel, 20);
  assert.equal(snapshot.torneos[0].tema_visual.color_primario, '#DC2626');
  assert.deepEqual(snapshot.categorias[0].copas_playoff, { oro: 'Copa de Oro', plata: 'Copa de Plata' });
  assert.equal(
    snapshot.equipos.find((e) => e.id === 'eq_regatas')?.descripcion,
    'Equipo histórico del club con base juvenil y juego rápido.'
  );

  const baseline = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });
  const fromSnapshot = calculateStandings({
    inscripciones: snapshot.inscripciones,
    equipos: snapshot.equipos,
    partidos: snapshot.partidos,
    scoring: snapshot.torneos[0],
    categoriaId: catMascId,
    zonaId: zonaAId,
  });
  assert.deepEqual(fromSnapshot, baseline);
});

// -----------------------------------------------------------------------------
// Phase 2.3 Hardening Domain Tests (A.2.3, A.5.3, A.5.4, A.5.5, A.5.7, A.6)
// -----------------------------------------------------------------------------
test('A.2.3: isSafeHttpUrl strictly accepts only https:// (rejects http://, javascript:, data:)', () => {
  assert.equal(isSafeHttpUrl('https://cdn.ligabase.app/logo.png'), true);
  assert.equal(isSafeHttpUrl('http://cdn.ligabase.app/logo.png'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:image/png;base64,AAA'), false);
  assert.equal(isSafeHttpUrl(null), true);
  assert.equal(isSafeHttpUrl(''), true);
});

test('A.5.3: deadline datetime-local round-trip uses fixed Argentina UTC-3 regardless of host timezone', () => {
  const iso = fromDatetimeLocalValue('2027-01-15T21:00');
  assert.equal(iso, '2027-01-16T00:00:00.000Z');
  assert.equal(toDatetimeLocalValue(iso), '2027-01-15T21:00');
  assert.equal(formatDeadlineDateTime(iso), '15/01/2027 21:00');

  // Reject impossible calendar date in datetime-local
  assert.equal(fromDatetimeLocalValue('2027-02-31T21:00'), null);
});

test('A.5.4 & A.5.5: parseArgentinaFechaHora rejects impossible dates & timezone suffixes; upcoming window includes matches up to 3h after start', () => {
  // Reject impossible calendar date & explicit timezone suffixes
  assert.equal(parseArgentinaFechaHora('2027-02-31T21:00:00'), null);
  assert.equal(parseArgentinaFechaHora('2027-01-15T21:00:00Z'), null);
  assert.equal(parseArgentinaFechaHora('2027-01-15T21:00:00+00:00'), null);
  assert.ok(parseArgentinaFechaHora('2027-01-15T21:00:00'));

  // Reference: 2027-01-15 22:00 Argentina => 2027-01-16T01:00:00Z
  const refUtc = new Date('2027-01-16T01:00:00.000Z');
  const inProgressMatch: Partido = {
    ...makeRegularMatch('p_in_progress', 'cat1', 'z1', 'e1', 'e2', 0, 0),
    estado: 'programado',
    puntos_local: null,
    puntos_visitante: null,
    fecha_hora: '2027-01-15T21:00:00', // started 1 hour ago (within [now - 3h, now + 48h])
  };
  const expiredMatch: Partido = {
    ...makeRegularMatch('p_expired', 'cat1', 'z1', 'e1', 'e2', 0, 0),
    estado: 'programado',
    puntos_local: null,
    puntos_visitante: null,
    fecha_hora: '2027-01-15T18:00:00', // started 4 hours ago (outside window)
  };

  const result = selectUpcomingMatches([expiredMatch, inProgressMatch], 'cat1', refUtc);
  assert.equal(result.mode, 'next_48h');
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].id, 'p_in_progress');
});

test('A.5.7: getAccessibleTextColorOnWhite guarantees >= 4.5:1 contrast on white and exposes --color-acento-text', () => {
  for (const hex of ['#EAB308', '#FEF08A', '#FFFFFF', '#FDE047', '#1D4ED8']) {
    const textHex = getAccessibleTextColorOnWhite(hex);
    const ratio = getContrastRatio(textHex, '#FFFFFF');
    assert.ok(
      ratio >= 4.5,
      `Expected accessible text color for ${hex} (${textHex}) to have contrast >= 4.5 on #FFFFFF, got ${ratio.toFixed(2)}`
    );
  }

  const vars = buildThemeCssVariables(DEFAULT_TEMA_VISUAL);
  assert.ok(vars['--color-acento-text'].startsWith('#'));
  assert.ok(getContrastRatio(vars['--color-acento-text'], '#FFFFFF') >= 4.5);
});

test('A.6: calculateScorersLeaderboard ignores stats from non-finalizado matches (programado / wo_local / postergado)', () => {
  const seed = buildSeedDataset();
  const catMascId = seed.categorias[0].id;
  const nonFinalStates = ['programado', 'wo_local', 'postergado'] as const;
  const nonFinishedMatches = seed.partidos.map((p, idx) =>
    p.categoria_id === catMascId
      ? { ...p, estado: nonFinalStates[idx % nonFinalStates.length] }
      : p
  );

  const publicStats = buildPublicStatsPayload({
    categoriaId: catMascId,
    estadisticas: seed.estadisticas,
    planteles: seed.planteles,
  });

  // Verify the seed payload actually contains stats so the assertion is meaningful
  assert.ok(Object.keys(publicStats.partidos).length >= 1);

  const leaders = calculateScorersLeaderboard({
    partidosStats: publicStats.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: nonFinishedMatches,
    categoriaId: catMascId,
  });

  // When no match is finalizado, leaderboard must be empty
  assert.equal(leaders.length, 0);
});
