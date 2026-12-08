import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStandings } from './standings';
import { buildSeedDataset } from './seedData';
import {
  checkRosterDniConflict,
  formatParciales,
  getSuggestedWoScore,
  isValidDni,
  isValidDorsal,
  normalizeDni,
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

test('Re-calculating standings after inverting a finished match never duplicates PJ', () => {
  const seed = buildSeedDataset();
  const invertedPartidos: Partido[] = seed.partidos.map((p) =>
    p.id === 'partido_f1_reg_hin'
      ? { ...p, puntos_local: 68, puntos_visitante: 75 }
      : p
  );

  const rows = calculateStandings({
    inscripciones: seed.inscripciones,
    equipos: seed.equipos,
    partidos: invertedPartidos,
    scoring: seed.torneos[0],
    categoriaId: seed.categorias[0].id,
    zonaId: seed.zonas[0].id,
  });

  const reg = rows.find((r) => r.equipo_nombre_corto === 'REG')!;
  const hin = rows.find((r) => r.equipo_nombre_corto === 'HIN')!;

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

test('Basketball match validation blocks ties on finalizado and suggests W.O. scores', () => {
  const tie = validateMatchResult({
    estado: 'finalizado',
    puntos_local: 70,
    puntos_visitante: 70,
    parciales_json: null,
  });
  assert.equal(tie.valid, false);
  assert.match(tie.error ?? '', /empates/i);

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

test('DNI normalization, roster conflict detection, and helpers', () => {
  assert.equal(normalizeDni('38.111.222'), '38111222');
  assert.equal(isValidDni('38111222'), true);
  assert.equal(isValidDni('123'), false);
  assert.equal(isValidDorsal(0), true);
  assert.equal(isValidDorsal(99), true);
  assert.equal(isValidDorsal(100), false);
  assert.equal(slugify('Torneo de Verano 2027!'), 'torneo-de-verano-2027');

  const seed = buildSeedDataset();
  const conflict = checkRosterDniConflict(
    seed.planteles,
    '38.111.222',
    'cat_verano_2027_primera__eq_hindu'
  );
  assert.ok(conflict !== null);
  assert.equal(conflict.inscripcion_equipo_id, 'cat_verano_2027_primera__eq_regatas');

  const sameTeam = checkRosterDniConflict(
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
