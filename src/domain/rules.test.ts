import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStandings } from './standings';
import { buildSeedDataset } from './seedData';
import { buildMatchSheetTeamData } from './matchSheet';
import {
  buildPlayoffBracket,
  checkPlayoffSlotConflict,
  formatPartidoFaseLabel,
  getPlayoffWinnerId,
  isValidOrdenLlave,
  makePlayoffPartidoId,
} from './playoffs';
import {
  calculateScorersLeaderboard,
  isValidPlayerPoints,
  makeEstadisticaPartidoId,
} from './scorers';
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
  formatNombreCompleto,
  formatParciales,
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
  validateMatchResult,
} from './validation';
import type { Partido, Torneo } from './types';

test('SEED_DATA standings: computes 2-1-0 points, PF, PC, DIF and tie-breakers accurately', () => {
  const seed = buildSeedDataset();
  const rows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  assert.equal(rows.length, 4);
  // 1st: Club Regatas (78-72 => 2 pts, DIF +6, PF 78)
  assert.equal(rows[0].equipo_nombre_corto, 'REG');
  assert.equal(rows[0].pj, 1);
  assert.equal(rows[0].pg, 1);
  assert.equal(rows[0].pp, 0);
  assert.equal(rows[0].pf, 78);
  assert.equal(rows[0].pc, 72);
  assert.equal(rows[0].dif, 6);
  assert.equal(rows[0].pts, 2);

  // 2nd: Villa San Martín (70-65 => 2 pts, DIF +5, PF 70)
  assert.equal(rows[1].equipo_nombre_corto, 'VSM');
  assert.equal(rows[1].pts, 2);
  assert.equal(rows[1].dif, 5);

  // 3rd: Sarmiento Básquet (65-70 => 1 pt, DIF -5, PF 65)
  assert.equal(rows[2].equipo_nombre_corto, 'SAR');
  assert.equal(rows[2].pts, 1);
  assert.equal(rows[2].dif, -5);

  // 4th: Hindú Club (72-78 => 1 pt, DIF -6, PF 72)
  assert.equal(rows[3].equipo_nombre_corto, 'HIN');
  assert.equal(rows[3].pts, 1);
  assert.equal(rows[3].dif, -6);
});

test('Re-calculating standings after editing a finished match or switching to W.O. / programado never drifts', () => {
  const seed = buildSeedDataset();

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
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  const reg = invertedRows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const hin = invertedRows.find((r) => r.equipo_nombre_corto === 'HIN')!;

  assert.equal(reg.pj, 1);
  assert.equal(reg.pg, 0);
  assert.equal(reg.pp, 1);
  assert.equal(reg.pts, 1);
  assert.equal(reg.dif, -7);

  assert.equal(hin.pj, 1);
  assert.equal(hin.pg, 1);
  assert.equal(hin.pp, 0);
  assert.equal(hin.pts, 2);
  assert.equal(hin.dif, 7);

  // 2. Switch that same finished match to wo_visitante (0-20): REG drops from 1 pt to 0 pts
  const woVisitantePartidos: Partido[] = seed.partidos.map((p) =>
    p.id === 'partido_f1_reg_hin'
      ? { ...p, estado: 'wo_visitante', puntos_local: 0, puntos_visitante: 20 }
      : p
  );

  const woRows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: woVisitantePartidos,
    scoring: seed.torneos[0],
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  const regWo = woRows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const hinWo = woRows.find((r) => r.equipo_nombre_corto === 'HIN')!;
  assert.equal(regWo.pj, 1);
  assert.equal(regWo.pts, 0);
  assert.equal(regWo.pf, 0);
  assert.equal(regWo.pc, 20);
  assert.equal(hinWo.pj, 1);
  assert.equal(hinWo.pts, 2);

  // 3. Revert match back to programado: both return to 0 PJ / 0 PTS cleanly
  const revertedPartidos: Partido[] = seed.partidos.map((p) =>
    p.id === 'partido_f1_reg_hin'
      ? { ...p, estado: 'programado', puntos_local: null, puntos_visitante: null }
      : p
  );

  const revertedRows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: revertedPartidos,
    scoring: seed.torneos[0],
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  assert.equal(revertedRows.find((r) => r.equipo_nombre_corto === 'REG')!.pj, 0);
  assert.equal(revertedRows.find((r) => r.equipo_nombre_corto === 'REG')!.pts, 0);
  assert.equal(revertedRows.find((r) => r.equipo_nombre_corto === 'HIN')!.pj, 0);
});

test('Head-to-Head tie-breaker ranks direct winner ahead when PTS, DIF, and PF are identical', () => {
  const seed = buildSeedDataset();
  const catId = seed.categorias[0].id;
  const zonaId = seed.zonas[0].id;

  // Scenario where Villa San Martín (VSM) and Club Regatas (REG) finish with identical
  // PTS=3, PF=140, PC=140, DIF=0, but VSM defeated REG head-to-head (70-60).
  // Alphabetically "Club Regatas" comes before "Villa San Martín", so H2H must put VSM above REG.
  const partidos: Partido[] = [
    {
      ...seed.partidos[0],
      id: 'm1',
      local_id: `${catId}__eq_vsm`,
      visitante_id: `${catId}__eq_regatas`,
      estado: 'finalizado',
      puntos_local: 70,
      puntos_visitante: 60,
    },
    {
      ...seed.partidos[0],
      id: 'm2',
      local_id: `${catId}__eq_regatas`,
      visitante_id: `${catId}__eq_hindu`,
      estado: 'finalizado',
      puntos_local: 80,
      puntos_visitante: 70,
    },
    {
      ...seed.partidos[0],
      id: 'm3',
      local_id: `${catId}__eq_hindu`,
      visitante_id: `${catId}__eq_vsm`,
      estado: 'finalizado',
      puntos_local: 80,
      puntos_visitante: 70,
    },
  ];

  // Now check a pure 2-way tie on PTS=3, DIF=0, PF=140 using 4th team (Sarmiento)
  const partidosTwoWay: Partido[] = [
    partidos[0], // VSM 70 - 60 REG
    partidos[1], // REG 80 - 70 HIN (REG total: 3 pts, 140 PF, 140 PC, DIF 0)
    {
      ...seed.partidos[0],
      id: 'm4',
      local_id: `${catId}__eq_sarmiento`,
      visitante_id: `${catId}__eq_vsm`,
      estado: 'finalizado',
      puntos_local: 80,
      puntos_visitante: 70, // VSM total: 3 pts, 140 PF, 140 PC, DIF 0
    },
  ];

  const rows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: partidosTwoWay,
    scoring: seed.torneos[0],
    categoriaId: catId,
    zonaId,
  });

  const vsmRow = rows.find((r) => r.equipo_nombre_corto === 'VSM')!;
  const regRow = rows.find((r) => r.equipo_nombre_corto === 'REG')!;

  assert.equal(vsmRow.pts, 3);
  assert.equal(regRow.pts, 3);
  assert.equal(vsmRow.dif, 0);
  assert.equal(regRow.dif, 0);
  assert.equal(vsmRow.pf, 140);
  assert.equal(regRow.pf, 140);
  // VSM beat REG directly, so VSM MUST rank higher than REG despite alphabetical order
  assert.ok(vsmRow.posicion < regRow.posicion);
});

test('W.O. awards 2 pts to winner and 0 pts to absent team', () => {
  const seed = buildSeedDataset();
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
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  const reg = rows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const sar = rows.find((r) => r.equipo_nombre_corto === 'SAR')!;
  assert.equal(reg.pj, 2);
  assert.equal(reg.pts, 4);
  assert.equal(sar.pj, 2);
  assert.equal(sar.pts, 1); // 1 pt from played loss + 0 pts from W.O.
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

test('DNI privacy: PBKDF2-HMAC-SHA256 IDs match seed data and public planteles never expose raw DNI', async () => {
  const seed = buildSeedDataset();
  const idA = await deriveJugadorIdFromDni('38.111.222');
  const idB = await deriveJugadorIdFromDni('38111222');

  assert.equal(idA, idB);
  assert.equal(isValidJugadorId(idA), true);
  assert.equal(idA.includes('38111222'), false);

  const serializedPublicPlanteles = JSON.stringify(seed.planteles);
  for (const j of seed.jugadores) {
    assert.equal(isValidJugadorId(j.id), true);
    assert.equal(
      await deriveJugadorIdFromDni(j.dni),
      j.id,
      `Seed jugador ${j.dni} must match PBKDF2-HMAC-SHA256 derivation`
    );
    assert.equal(
      serializedPublicPlanteles.includes(j.dni),
      false,
      `Raw DNI ${j.dni} leaked into public planteles!`
    );
    assert.equal(
      serializedPublicPlanteles.includes(j.fecha_nacimiento),
      false,
      `Birthdate leaked into public planteles!`
    );
    if (j.telefono) {
      assert.equal(
        serializedPublicPlanteles.includes(j.telefono),
        false,
        `Phone leaked into public planteles!`
      );
    }
  }

  // Private mirror matches every public roster entry 1-to-1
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
    const priv = seed.plantelesPrivado.find((x) => x.id === p.id);
    assert.ok(priv, `Missing plantelesPrivado mirror for ${p.id}`);
    assert.equal(priv.inscripcion_equipo_id, p.inscripcion_equipo_id);
    assert.equal(priv.jugador_id, p.jugador_id);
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

  // Delegate invitation email keys
  assert.equal(normalizeEmailKey('  Delegado.Club@Gmail.COM '), 'delegado.club@gmail.com');
  assert.equal(isValidEmailKey('delegado.club+1@gmail.com'), true);
  assert.equal(isValidEmailKey('not-an-email'), false);
  assert.equal(isValidEmailKey('UPPER@gmail.com'), false);

  // Roster deadline comparison
  const refNow = new Date('2027-01-15T12:00:00.000Z');
  assert.equal(isRosterDeadlinePassed(null, refNow), false);
  assert.equal(isRosterDeadlinePassed('2027-01-20T23:59:00.000Z', refNow), false);
  assert.equal(isRosterDeadlinePassed('2027-01-10T23:59:00.000Z', refNow), true);

  // Safe URL validation blocks XSS schemes
  assert.equal(isSafeHttpUrl(null), true);
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('https://cdn.ligabase.app/escudo.png'), true);
  assert.equal(isSafeHttpUrl('http://example.com/logo.svg'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);

  const seed = buildSeedDataset();
  const conflict = await checkRosterDniConflict(
    seed.planteles,
    '38.111.222',
    'cat_verano_2027_primera__eq_hindu'
  );
  assert.ok(conflict !== null);
  assert.equal(conflict.inscripcion_equipo_id, 'cat_verano_2027_primera__eq_regatas');

  const sameTeam = await checkRosterDniConflict(
    seed.planteles,
    '38111222',
    'cat_verano_2027_primera__eq_regatas'
  );
  assert.equal(sameTeam, null);

  assert.equal(
    formatParciales({ local: [18, 22, 19, 19], visitante: [20, 16, 18, 18] }),
    '18-20 | 22-16 | 19-18 | 19-18'
  );
});

test('selectDefaultTournament prefers most recent en_curso tournament', () => {
  const torneos: Torneo[] = [
    {
      id: 't1',
      nombre: 'Clausura 2026',
      slug: 'clausura-2026',
      fecha_inicio: '2026-08-01',
      fecha_fin: '2026-12-01',
      fecha_limite_lista: null,
      estado: 'finalizado',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
    },
    {
      id: 't2',
      nombre: 'Verano 2027',
      slug: 'verano-2027',
      fecha_inicio: '2027-01-14',
      fecha_fin: '2027-03-15',
      fecha_limite_lista: null,
      estado: 'en_curso',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
    },
    {
      id: 't3',
      nombre: 'Apertura 2027',
      slug: 'apertura-2027',
      fecha_inicio: '2027-04-01',
      fecha_fin: '2027-07-01',
      fecha_limite_lista: null,
      estado: 'en_curso',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
    },
  ];
  assert.equal(selectDefaultTournament(torneos)?.id, 't3');
});

test('Match Sheet builder: orders by dorsal, filters disabled players, counts CONF informatively, and guards DNI visibility', () => {
  const seed = buildSeedDataset();
  const regatasInsId = 'cat_verano_2027_primera__eq_regatas';
  const regatasEquipo = seed.equipos.find((e) => e.id === 'eq_regatas')!;
  const dniByJugadorId = new Map(seed.jugadores.map((j) => [j.id, j.dni]));

  // Add an extra disabled player + two extra CONF players to verify >3 CONF does not block
  const augmentedPlanteles = [
    ...seed.planteles,
    {
      id: 'cat_verano_2027_primera__jug_disabled_01',
      inscripcion_equipo_id: regatasInsId,
      categoria_id: 'cat_verano_2027_primera',
      jugador_id: 'jug_00000000000000000001',
      nombre_completo: 'Jugador Inhabilitado',
      dorsal: 1,
      es_confederado: true,
      habilitado: false,
    },
    {
      id: 'cat_verano_2027_primera__jug_conf_extra_01',
      inscripcion_equipo_id: regatasInsId,
      categoria_id: 'cat_verano_2027_primera',
      jugador_id: 'jug_00000000000000000002',
      nombre_completo: 'Conf Extra Uno',
      dorsal: 2,
      es_confederado: true,
      habilitado: true,
    },
    {
      id: 'cat_verano_2027_primera__jug_conf_extra_02',
      inscripcion_equipo_id: regatasInsId,
      categoria_id: 'cat_verano_2027_primera',
      jugador_id: 'jug_00000000000000000003',
      nombre_completo: 'Conf Extra Dos',
      dorsal: 3,
      es_confederado: true,
      habilitado: true,
    },
  ];

  // Admin / Own-team delegate view (canViewDni = true)
  const visibleSheet = buildMatchSheetTeamData({
    inscripcionId: regatasInsId,
    equipo: regatasEquipo,
    planteles: augmentedPlanteles,
    canViewDni: true,
    dniByJugadorId,
  });

  // Disabled player excluded, sorted strictly by dorsal ascending
  assert.equal(visibleSheet.disabledCount, 1);
  assert.deepEqual(
    visibleSheet.players.map((p) => p.dorsal),
    [2, 3, 4, 7, 9, 11, 15]
  );
  // Seed Regatas has 4 CONF + 2 added CONF = 6 CONF counted informatively without blocking
  assert.equal(visibleSheet.confederadosCount, 6);
  assert.equal(
    visibleSheet.confSummaryText,
    'Confederados en plantel: 6 — Máximo 3 en cancha'
  );
  // Seed players expose DNI when canViewDni is true
  const p4 = visibleSheet.players.find((p) => p.dorsal === 4)!;
  assert.equal(p4.dni, '38111222');

  // Rival team viewed by delegate (canViewDni = false): NEVER exposes DNI even if map passed
  const rivalSheet = buildMatchSheetTeamData({
    inscripcionId: regatasInsId,
    equipo: regatasEquipo,
    planteles: augmentedPlanteles,
    canViewDni: false,
    dniByJugadorId,
  });
  assert.equal(rivalSheet.players.length, 7);
  assert.ok(rivalSheet.players.every((p) => p.dni === null));
});

test('Playoffs NEVER affect regular-season standings (including finished and W.O. matches in all playoff phases)', () => {
  const seed = buildSeedDataset();
  const catId = seed.categorias[0].id;
  const zonaId = seed.zonas[0].id;

  const baseline = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catId,
    zonaId,
  });

  const playoffMatches: Partido[] = [
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catId, 'octavos', 1),
      zona_id: null,
      fase: 'octavos',
      numero_fecha: 1,
      orden_llave: 1,
      local_id: `${catId}__eq_hindu`,
      visitante_id: `${catId}__eq_regatas`,
      estado: 'finalizado',
      puntos_local: 110,
      puntos_visitante: 40,
    },
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catId, 'cuartos', 1),
      zona_id: zonaId, // even if someone passed a zona_id, fase !== 'regular' MUST exclude it
      fase: 'cuartos',
      numero_fecha: 2,
      orden_llave: 1,
      local_id: `${catId}__eq_sarmiento`,
      visitante_id: `${catId}__eq_vsm`,
      estado: 'wo_local',
      puntos_local: 20,
      puntos_visitante: 0,
    },
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catId, 'semis', 1),
      zona_id: null,
      fase: 'semis',
      numero_fecha: 3,
      orden_llave: 1,
      local_id: `${catId}__eq_regatas`,
      visitante_id: `${catId}__eq_vsm`,
      estado: 'finalizado',
      puntos_local: 85,
      puntos_visitante: 79,
    },
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catId, 'tercer_puesto', 1),
      zona_id: null,
      fase: 'tercer_puesto',
      numero_fecha: 5,
      orden_llave: 1,
      local_id: `${catId}__eq_hindu`,
      visitante_id: `${catId}__eq_sarmiento`,
      estado: 'wo_visitante',
      puntos_local: 0,
      puntos_visitante: 20,
    },
    {
      ...seed.partidos[0],
      id: makePlayoffPartidoId(catId, 'final', 1),
      zona_id: null,
      fase: 'final',
      numero_fecha: 4,
      orden_llave: 1,
      local_id: `${catId}__eq_regatas`,
      visitante_id: `${catId}__eq_sarmiento`,
      estado: 'finalizado',
      puntos_local: 92,
      puntos_visitante: 88,
    },
  ];

  const withPlayoffs = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: [...seed.partidos, ...playoffMatches],
    scoring: seed.torneos[0],
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(withPlayoffs, baseline);
});

test('Playoffs domain: orden_llave bounds, deterministic slot IDs, conflict detection, and bracket structure', () => {
  const seed = buildSeedDataset();
  const catId = seed.categorias[0].id;

  // orden_llave bounds
  assert.equal(isValidOrdenLlave('regular', null), true);
  assert.equal(isValidOrdenLlave('regular', 1), false);
  assert.equal(isValidOrdenLlave('octavos', 1), true);
  assert.equal(isValidOrdenLlave('octavos', 8), true);
  assert.equal(isValidOrdenLlave('octavos', 9), false);
  assert.equal(isValidOrdenLlave('cuartos', 4), true);
  assert.equal(isValidOrdenLlave('cuartos', 5), false);
  assert.equal(isValidOrdenLlave('semis', 2), true);
  assert.equal(isValidOrdenLlave('semis', 3), false);
  assert.equal(isValidOrdenLlave('final', 1), true);
  assert.equal(isValidOrdenLlave('final', 2), false);
  assert.equal(isValidOrdenLlave('tercer_puesto', 1), true);
  assert.equal(isValidOrdenLlave('tercer_puesto', 0), false);

  // Deterministic slot IDs
  const semi1Id = makePlayoffPartidoId(catId, 'semis', 1);
  assert.equal(semi1Id, `playoff__${catId}__semis__1`);

  // Empty bracket when only regular matches exist
  const regularOnly = seed.partidos.filter((p) => p.fase === 'regular');
  const emptyBracket = buildPlayoffBracket(regularOnly);
  assert.equal(emptyBracket.hasPlayoffs, false);
  assert.equal(emptyBracket.rounds.length, 0);
  assert.equal(emptyBracket.championInscripcionId, null);

  // Seed includes valid Cuartos de Final playoff matches with unique orden_llave
  const seedBracket = buildPlayoffBracket(seed.partidos);
  assert.equal(seedBracket.hasPlayoffs, true);
  assert.equal(seedBracket.rounds[0].fase, 'cuartos');
  assert.equal(seedBracket.rounds[0].slots[0].partido?.orden_llave, 1);
  assert.equal(seedBracket.rounds[0].slots[1].partido?.orden_llave, 2);

  const semi1: Partido = {
    ...seed.partidos[0],
    id: semi1Id,
    zona_id: null,
    fase: 'semis',
    numero_fecha: 3,
    orden_llave: 1,
    local_id: `${catId}__eq_regatas`,
    visitante_id: `${catId}__eq_hindu`,
    estado: 'finalizado',
    puntos_local: 81,
    puntos_visitante: 74,
  };
  const finalMatch: Partido = {
    ...seed.partidos[0],
    id: makePlayoffPartidoId(catId, 'final', 1),
    zona_id: null,
    fase: 'final',
    numero_fecha: 4,
    orden_llave: 1,
    local_id: `${catId}__eq_regatas`,
    visitante_id: `${catId}__eq_vsm`,
    estado: 'wo_visitante',
    puntos_local: 0,
    puntos_visitante: 20,
  };
  const thirdPlace: Partido = {
    ...seed.partidos[0],
    id: makePlayoffPartidoId(catId, 'tercer_puesto', 1),
    zona_id: null,
    fase: 'tercer_puesto',
    numero_fecha: 5,
    orden_llave: 1,
    local_id: `${catId}__eq_hindu`,
    visitante_id: `${catId}__eq_sarmiento`,
    estado: 'programado',
    puntos_local: null,
    puntos_visitante: null,
  };

  // Conflict detection per (categoria, fase, orden_llave)
  assert.equal(checkPlayoffSlotConflict([semi1, finalMatch], 'semis', 1)?.id, semi1Id);
  assert.equal(checkPlayoffSlotConflict([semi1, finalMatch], 'semis', 1, semi1Id), null);
  assert.equal(checkPlayoffSlotConflict([semi1, finalMatch], 'semis', 2), null);

  // Winner & label formatting
  assert.equal(getPlayoffWinnerId(semi1), `${catId}__eq_regatas`);
  assert.equal(getPlayoffWinnerId(finalMatch), `${catId}__eq_vsm`);
  assert.equal(getPlayoffWinnerId(thirdPlace), null);
  assert.equal(formatPartidoFaseLabel(semi1), 'Semifinales · Llave #1');
  assert.equal(formatPartidoFaseLabel(finalMatch), 'Final');
  assert.equal(formatPartidoFaseLabel(thirdPlace), '3er Puesto');
  assert.equal(formatPartidoFaseLabel(seed.partidos[0]), 'Fecha 1');

  // Bracket builder creates balanced Semis (2 slots: 1 filled, 2 null placeholder) -> Final (1 slot)
  // and separates 3er Puesto + champion
  const bracket = buildPlayoffBracket([...regularOnly, semi1, finalMatch, thirdPlace]);
  assert.equal(bracket.hasPlayoffs, true);
  assert.deepEqual(
    bracket.rounds.map((r) => r.fase),
    ['semis', 'final']
  );
  assert.equal(bracket.rounds[0].slots.length, 2);
  assert.equal(bracket.rounds[0].slots[0].partido?.id, semi1Id);
  assert.equal(bracket.rounds[0].slots[1].partido, null);
  assert.equal(bracket.rounds[1].slots.length, 1);
  assert.equal(bracket.rounds[1].slots[0].partido?.id, finalMatch.id);
  assert.equal(bracket.thirdPlaceMatch?.id, thirdPlace.id);
  assert.equal(bracket.championInscripcionId, `${catId}__eq_vsm`);
});

test('Goleadores leaderboard from public_stats: produces exact same ranking, PJ, PTS, PPG and zero PII', () => {
  const seed = buildSeedDataset();
  const catId = seed.categorias[0].id;
  const regatasPlayers = seed.planteles.filter(
    (p) => p.inscripcion_equipo_id === `${catId}__eq_regatas`
  );
  const hinduPlayers = seed.planteles.filter(
    (p) => p.inscripcion_equipo_id === `${catId}__eq_hindu`
  );

  // Validation checks
  assert.equal(isValidPlayerPoints(0), true);
  assert.equal(isValidPlayerPoints(42), true);
  assert.equal(isValidPlayerPoints(200), true);
  assert.equal(isValidPlayerPoints(-1), false);
  assert.equal(isValidPlayerPoints(201), false);
  assert.equal(isValidPlayerPoints(12.5), false);
  assert.equal(
    makeEstadisticaPartidoId('partido_f1_reg_hin', regatasPlayers[0].jugador_id),
    `partido_f1_reg_hin__${regatasPlayers[0].jugador_id}`
  );

  const extraFinishedPlayoff: Partido = {
    ...seed.partidos[0],
    id: makePlayoffPartidoId(catId, 'final', 1),
    fase: 'final',
    orden_llave: 1,
    zona_id: null,
    local_id: `${catId}__eq_regatas`,
    visitante_id: `${catId}__eq_hindu`,
    estado: 'finalizado',
    puntos_local: 84,
    puntos_visitante: 79,
  };

  const p1 = regatasPlayers[0]; // 2 games: 20 + 0 = 20 pts, 2 PJ, 10.0 PPG
  const p2 = regatasPlayers[1]; // 2 games: 15 + 18 = 33 pts, 2 PJ, 16.5 PPG
  const p3 = hinduPlayers[0]; // 1 game: 20 pts, 1 PJ, 20.0 PPG -> wins tiebreak over p1 on PPG
  const p4 = hinduPlayers[1]; // 1 game: 0 pts -> excluded from leaderboard

  const estadisticas = [
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', p1.jugador_id),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catId,
      jugador_id: p1.jugador_id,
      equipo_id: 'eq_regatas',
      puntos: 20,
    },
    {
      id: makeEstadisticaPartidoId(extraFinishedPlayoff.id, p1.jugador_id),
      partido_id: extraFinishedPlayoff.id,
      categoria_id: catId,
      jugador_id: p1.jugador_id,
      equipo_id: 'eq_regatas',
      puntos: 0,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', p2.jugador_id),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catId,
      jugador_id: p2.jugador_id,
      equipo_id: 'eq_regatas',
      puntos: 15,
    },
    {
      id: makeEstadisticaPartidoId(extraFinishedPlayoff.id, p2.jugador_id),
      partido_id: extraFinishedPlayoff.id,
      categoria_id: catId,
      jugador_id: p2.jugador_id,
      equipo_id: 'eq_regatas',
      puntos: 18,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', p3.jugador_id),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catId,
      jugador_id: p3.jugador_id,
      equipo_id: 'eq_hindu',
      puntos: 20,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', p4.jugador_id),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catId,
      jugador_id: p4.jugador_id,
      equipo_id: 'eq_hindu',
      puntos: 0,
    },
    // Ignored: belongs to programado match
    {
      id: makeEstadisticaPartidoId('partido_f2_reg_sar', p1.jugador_id),
      partido_id: 'partido_f2_reg_sar',
      categoria_id: catId,
      jugador_id: p1.jugador_id,
      equipo_id: 'eq_regatas',
      puntos: 50,
    },
    // Ignored: other category
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', p3.jugador_id),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: 'cat_otra',
      jugador_id: p3.jugador_id,
      equipo_id: 'eq_hindu',
      puntos: 99,
    },
  ];

  // Build precomputed public_stats doc from base estadisticas + planteles
  const publicStatsPayload = buildPublicStatsPayload({
    categoriaId: catId,
    estadisticas,
    planteles: seed.planteles,
  });

  // Compute leaderboard ONLY from public_stats + partidos + equipos + inscripciones (no planteles!)
  const rows = calculateScorersLeaderboard({
    partidosStats: publicStatsPayload.partidos,
    equipos: seed.equipos,
    inscripciones: seed.inscripciones,
    partidos: [...seed.partidos, extraFinishedPlayoff],
    categoriaId: catId,
  });

  assert.equal(rows.length, 3);
  assert.equal(rows[0].posicion, 1);
  assert.equal(rows[0].jugador_id, p2.jugador_id);
  assert.equal(rows[0].nombre_completo, p2.nombre_completo);
  assert.equal(rows[0].dorsal, p2.dorsal);
  assert.equal(rows[0].pj, 2);
  assert.equal(rows[0].puntos, 33);
  assert.equal(rows[0].promedio, 16.5);

  assert.equal(rows[1].posicion, 2);
  assert.equal(rows[1].jugador_id, p3.jugador_id);
  assert.equal(rows[1].pj, 1);
  assert.equal(rows[1].puntos, 20);
  assert.equal(rows[1].promedio, 20);

  assert.equal(rows[2].posicion, 3);
  assert.equal(rows[2].jugador_id, p1.jugador_id);
  assert.equal(rows[2].pj, 2);
  assert.equal(rows[2].puntos, 20);
  assert.equal(rows[2].promedio, 10);

  // Verify zero DNI leaks in both public_stats payload and leaderboard rows
  const serialized = JSON.stringify({ publicStatsPayload, rows });
  for (const j of seed.jugadores) {
    assert.equal(serialized.includes(j.dni), false, `DNI ${j.dni} leaked into public_stats!`);
  }
});

test('Public snapshots round-trip: converts map-indexed docs cleanly, omits planteles/PII, and standings ignore playoffs', () => {
  const seed = buildSeedDataset();
  const catId = seed.categorias[0].id;
  const zonaId = seed.zonas[0].id;

  // Include a finished playoff match in the tournament doc to verify standings still ignore it
  const finishedPlayoff: Partido = {
    ...seed.partidos[0],
    id: makePlayoffPartidoId(catId, 'semis', 1),
    zona_id: null,
    fase: 'semis',
    numero_fecha: 3,
    orden_llave: 1,
    local_id: `${catId}__eq_hindu`,
    visitante_id: `${catId}__eq_regatas`,
    estado: 'finalizado',
    puntos_local: 105,
    puntos_visitante: 55,
  };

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
      partidos: [...seed.partidos, finishedPlayoff],
    }),
    actualizado_en: '2027-01-15T18:05:00.000Z',
  };

  // Verify public_snapshots/{torneoId} has zero equipos or planteles keys
  assert.deepEqual(Object.keys(torneoDoc).sort(), [
    'actualizado_en',
    'categorias',
    'inscripciones',
    'partidos',
    'torneo',
    'zonas',
  ]);

  const snapshot = publicDocsToSnapshot({
    indexDoc,
    equiposDoc,
    torneoDocs: [torneoDoc],
  });

  assert.equal(snapshot.planteles.length, 0);
  assert.equal(snapshot.torneos.length, 1);
  assert.equal(snapshot.equipos.length, seed.equipos.length);
  assert.equal(snapshot.actualizado_en, '2027-01-15T18:05:00.000Z');

  // Standings computed from reconstructed snapshot MUST match baseline regular-season standings
  const baseline = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: seed.partidos,
    scoring: seed.torneos[0],
    categoriaId: catId,
    zonaId,
  });
  const fromSnapshot = calculateStandings({
    inscripciones: snapshot.inscripciones,
    equipos: snapshot.equipos,
    partidos: snapshot.partidos,
    scoring: snapshot.torneos[0],
    categoriaId: catId,
    zonaId,
  });

  assert.deepEqual(fromSnapshot, baseline);
});



