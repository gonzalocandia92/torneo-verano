import {
  DEFAULT_TEMA_VISUAL,
  type Categoria,
  type Equipo,
  type EstadisticaPartido,
  type InscripcionEquipo,
  type Jugador,
  type Partido,
  type PlantelJugador,
  type PlantelJugadorPrivado,
  type PublicTournamentSnapshot,
  type Torneo,
  type Zona,
} from './types';
import {
  formatNombreCompleto,
  makeInscripcionId,
  makePlantelId,
} from './validation';
import { makePlayoffPartidoId } from './playoffs';
import { makeEstadisticaPartidoId } from './scorers';
import { getArgentinaDateKeyWithOffset } from './upcoming';

/**
 * Precomputed PBKDF2-HMAC-SHA256 (100,000 iterations, salt `ligabase:dni:pbkdf2:v2`)
 * digests for all 11 SEED_DATA DNIs so `buildSeedDataset()` stays synchronous in React
 * preview mode while matching `deriveJugadorIdFromDni()` bit-for-bit (asserted in tests).
 */
const SEED_PBKDF2_JUGADOR_IDS: Record<string, string> = {
  '38111222': 'jug_d8ab8e2842838ce9ca81',
  '39222333': 'jug_f51e5504b94a38af06ff',
  '40333444': 'jug_5bd25ac537073407ee27',
  '41444555': 'jug_5b81885fd6b5470987bc',
  '42555666': 'jug_5655a82a81e0edddd1c5',
  '37666777': 'jug_e88e6f5358bc157bdfa7',
  '43777888': 'jug_a3d955c47c27d0f666f7',
  '44888999': 'jug_3ac6d0ff34dea356b2cd',
  '45999000': 'jug_2132188c477d593181ba',
  '46100200': 'jug_4b90643cc4251715c26b',
  '46200300': 'jug_baf05f8908edbfce4443',
};

export interface SeedDelegateInvite {
  email: string;
  equipo_id: string;
}

export interface SeedDataset extends PublicTournamentSnapshot {
  jugadores: Jugador[];
  plantelesPrivado: PlantelJugadorPrivado[];
  estadisticas: EstadisticaPartido[];
  invitacionesDelegados: SeedDelegateInvite[];
}

export function buildSeedDataset(now: Date = new Date()): SeedDataset {
  const torneoId = 'torneo_verano_2027';
  const catMascId = 'cat_verano_2027_masculino';
  const catFemId = 'cat_verano_2027_femenino';
  const zonaMascAId = 'zona_verano_2027_masc_a';
  const zonaMascBId = 'zona_verano_2027_masc_b';
  const zonaFemUnicaId = 'zona_verano_2027_fem_unica';

  // Future roster deadline (+30 days) and tomorrow's date in Argentina time
  const futureDeadlineIso = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const tomorrowAr = getArgentinaDateKeyWithOffset(1, now);
  const pastFecha1Ar = getArgentinaDateKeyWithOffset(-3, now);

  const torneos: Torneo[] = [
    {
      id: torneoId,
      nombre: 'Torneo de Verano 2027',
      slug: 'verano-2027',
      fecha_inicio: '2027-01-14',
      fecha_fin: '2027-03-15',
      fecha_limite_lista: futureDeadlineIso,
      estado: 'en_curso',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
      max_jugadores_plantel: 20,
      tema_visual: { ...DEFAULT_TEMA_VISUAL },
    },
  ];

  const categorias: Categoria[] = [
    {
      id: catMascId,
      torneo_id: torneoId,
      nombre: 'Torneo Masculino',
      formato: 'zonas_y_playoffs',
      copas_playoff: {
        oro: 'Copa de Oro',
        plata: 'Copa de Plata',
      },
    },
    {
      id: catFemId,
      torneo_id: torneoId,
      nombre: 'Torneo Femenino',
      formato: 'zonas_y_playoffs',
      copas_playoff: {
        oro: 'Copa de Oro',
        plata: 'Copa de Plata',
      },
    },
  ];

  const zonas: Zona[] = [
    { id: zonaMascAId, categoria_id: catMascId, nombre: 'Zona A' },
    { id: zonaMascBId, categoria_id: catMascId, nombre: 'Zona B' },
    { id: zonaFemUnicaId, categoria_id: catFemId, nombre: 'Zona Única' },
  ];

  const equipos: Equipo[] = [
    // Masculino — Zona A
    {
      id: 'eq_regatas',
      nombre: 'Club Regatas',
      nombre_corto: 'REG',
      escudo_url: null,
      color_primario: '#1D4ED8',
      descripcion: 'Equipo histórico del club con base juvenil y juego rápido.',
    },
    {
      id: 'eq_hindu',
      nombre: 'Hindú Club',
      nombre_corto: 'HIN',
      escudo_url: null,
      color_primario: '#15803D',
      descripcion: 'Plantel con experiencia en torneos de verano y defensa intensa.',
    },
    {
      id: 'eq_sarmiento',
      nombre: 'Sarmiento Básquet',
      nombre_corto: 'SAR',
      escudo_url: null,
      color_primario: '#B91C1C',
      descripcion: 'Debutantes en esta edición con fuerte juego exterior.',
    },
    {
      id: 'eq_vsm',
      nombre: 'Villa San Martín',
      nombre_corto: 'VSM',
      escudo_url: null,
      color_primario: '#0F172A',
      descripcion: 'Campeones de la edición anterior, buscan defender el título.',
    },
    // Masculino — Zona B
    {
      id: 'eq_atletico_norte',
      nombre: 'Atlético Norte',
      nombre_corto: 'ATN',
      escudo_url: null,
      color_primario: '#0369A1',
      descripcion: 'Conjunto físico con rotación larga y ritmo sostenido.',
    },
    {
      id: 'eq_union_sur',
      nombre: 'Unión Sur',
      nombre_corto: 'UNS',
      escudo_url: null,
      color_primario: '#7C3AED',
      descripcion: 'Equipo ordenado con alto porcentaje desde la línea de tres.',
    },
    {
      id: 'eq_nautico',
      nombre: 'Náutico',
      nombre_corto: 'NAU',
      escudo_url: null,
      color_primario: '#0D9488',
      descripcion: 'Base joven formada en las inferiores del club costero.',
    },
    {
      id: 'eq_estudiantes',
      nombre: 'Estudiantes',
      nombre_corto: 'EST',
      escudo_url: null,
      color_primario: '#C2410C',
      descripcion: 'Clásico animador del verano con fuerte presión en toda la cancha.',
    },
    // Femenino — Zona Única
    {
      id: 'eq_regatas_fem',
      nombre: 'Regatas Femenino',
      nombre_corto: 'REF',
      escudo_url: null,
      color_primario: '#2563EB',
      descripcion: 'Equipo de transición veloz y gran solidez defensiva.',
    },
    {
      id: 'eq_hindu_fem',
      nombre: 'Hindú Femenino',
      nombre_corto: 'HIF',
      escudo_url: null,
      color_primario: '#16A34A',
      descripcion: 'Combinación de experiencia y tiro perimetral consistente.',
    },
    {
      id: 'eq_sarmiento_fem',
      nombre: 'Sarmiento Femenino',
      nombre_corto: 'SAF',
      escudo_url: null,
      color_primario: '#DC2626',
      descripcion: 'Plantel intenso que apuesta al juego colectivo.',
    },
    {
      id: 'eq_vsm_fem',
      nombre: 'Villa San Martín Femenino',
      nombre_corto: 'VSF',
      escudo_url: null,
      color_primario: '#1E293B',
      descripcion: 'Dominio en la pintura y defensa en zona compacta.',
    },
  ];

  const inscSpecs: Array<{ categoria_id: string; zona_id: string; equipo_id: string }> = [
    { categoria_id: catMascId, zona_id: zonaMascAId, equipo_id: 'eq_regatas' },
    { categoria_id: catMascId, zona_id: zonaMascAId, equipo_id: 'eq_hindu' },
    { categoria_id: catMascId, zona_id: zonaMascAId, equipo_id: 'eq_sarmiento' },
    { categoria_id: catMascId, zona_id: zonaMascAId, equipo_id: 'eq_vsm' },
    { categoria_id: catMascId, zona_id: zonaMascBId, equipo_id: 'eq_atletico_norte' },
    { categoria_id: catMascId, zona_id: zonaMascBId, equipo_id: 'eq_union_sur' },
    { categoria_id: catMascId, zona_id: zonaMascBId, equipo_id: 'eq_nautico' },
    { categoria_id: catMascId, zona_id: zonaMascBId, equipo_id: 'eq_estudiantes' },
    { categoria_id: catFemId, zona_id: zonaFemUnicaId, equipo_id: 'eq_regatas_fem' },
    { categoria_id: catFemId, zona_id: zonaFemUnicaId, equipo_id: 'eq_hindu_fem' },
    { categoria_id: catFemId, zona_id: zonaFemUnicaId, equipo_id: 'eq_sarmiento_fem' },
    { categoria_id: catFemId, zona_id: zonaFemUnicaId, equipo_id: 'eq_vsm_fem' },
  ];

  const inscripciones: InscripcionEquipo[] = inscSpecs.map((spec) => ({
    id: makeInscripcionId(spec.categoria_id, spec.equipo_id),
    categoria_id: spec.categoria_id,
    zona_id: spec.zona_id,
    equipo_id: spec.equipo_id,
    estado: 'aprobado',
    monto_inscripcion_pactado: 0,
  }));

  const rawPlayers: Array<{
    dni: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: string;
    telefono: string;
    categoria_id: string;
    equipo_id: string;
    dorsal: number;
    es_confederado: boolean;
  }> = [
    {
      dni: '38111222',
      nombre: 'Lucas',
      apellido: 'Fernández',
      fecha_nacimiento: '1994-05-12',
      telefono: '3624111222',
      categoria_id: catMascId,
      equipo_id: 'eq_regatas',
      dorsal: 4,
      es_confederado: true,
    },
    {
      dni: '39222333',
      nombre: 'Martín',
      apellido: 'Gómez',
      fecha_nacimiento: '1995-08-21',
      telefono: '3624222333',
      categoria_id: catMascId,
      equipo_id: 'eq_regatas',
      dorsal: 7,
      es_confederado: true,
    },
    {
      dni: '40333444',
      nombre: 'Tomás',
      apellido: 'Silva',
      fecha_nacimiento: '1997-03-09',
      telefono: '3624333444',
      categoria_id: catMascId,
      equipo_id: 'eq_regatas',
      dorsal: 11,
      es_confederado: true,
    },
    {
      dni: '41444555',
      nombre: 'Agustín',
      apellido: 'Pérez',
      fecha_nacimiento: '1998-11-18',
      telefono: '3624444555',
      categoria_id: catMascId,
      equipo_id: 'eq_regatas',
      dorsal: 15,
      es_confederado: true,
    },
    {
      dni: '42555666',
      nombre: 'Mateo',
      apellido: 'Ruiz',
      fecha_nacimiento: '2000-02-14',
      telefono: '3624555666',
      categoria_id: catMascId,
      equipo_id: 'eq_regatas',
      dorsal: 9,
      es_confederado: false,
    },
    {
      dni: '37666777',
      nombre: 'Franco',
      apellido: 'Díaz',
      fecha_nacimiento: '1993-07-04',
      telefono: '3624666777',
      categoria_id: catMascId,
      equipo_id: 'eq_hindu',
      dorsal: 5,
      es_confederado: true,
    },
    {
      dni: '43777888',
      nombre: 'Julián',
      apellido: 'López',
      fecha_nacimiento: '2001-09-25',
      telefono: '3624777888',
      categoria_id: catMascId,
      equipo_id: 'eq_hindu',
      dorsal: 10,
      es_confederado: false,
    },
    {
      dni: '44888999',
      nombre: 'Nicolás',
      apellido: 'Romero',
      fecha_nacimiento: '2002-04-30',
      telefono: '3624888999',
      categoria_id: catMascId,
      equipo_id: 'eq_sarmiento',
      dorsal: 8,
      es_confederado: true,
    },
    {
      dni: '45999000',
      nombre: 'Santiago',
      apellido: 'Torres',
      fecha_nacimiento: '2003-01-19',
      telefono: '3624999000',
      categoria_id: catMascId,
      equipo_id: 'eq_vsm',
      dorsal: 12,
      es_confederado: false,
    },
    {
      dni: '46100200',
      nombre: 'Camila',
      apellido: 'Rojas',
      fecha_nacimiento: '1999-06-14',
      telefono: '3624100200',
      categoria_id: catFemId,
      equipo_id: 'eq_regatas_fem',
      dorsal: 6,
      es_confederado: false,
    },
    {
      dni: '46200300',
      nombre: 'Julieta',
      apellido: 'Medina',
      fecha_nacimiento: '2000-10-03',
      telefono: '3624200300',
      categoria_id: catFemId,
      equipo_id: 'eq_hindu_fem',
      dorsal: 10,
      es_confederado: false,
    },
  ];

  const jugadores: Jugador[] = rawPlayers.map((p) => ({
    id: SEED_PBKDF2_JUGADOR_IDS[p.dni],
    dni: p.dni,
    nombre: p.nombre,
    apellido: p.apellido,
    fecha_nacimiento: p.fecha_nacimiento,
    telefono: p.telefono,
  }));

  const planteles: PlantelJugador[] = rawPlayers.map((p) => {
    const jugadorId = SEED_PBKDF2_JUGADOR_IDS[p.dni];
    return {
      id: makePlantelId(p.categoria_id, jugadorId),
      inscripcion_equipo_id: makeInscripcionId(p.categoria_id, p.equipo_id),
      categoria_id: p.categoria_id,
      jugador_id: jugadorId,
      nombre_completo: formatNombreCompleto(p.nombre, p.apellido),
      dorsal: p.dorsal,
      es_confederado: p.es_confederado,
      habilitado: true,
    };
  });

  const plantelesPrivado: PlantelJugadorPrivado[] = rawPlayers.map((p) => {
    const jugadorId = SEED_PBKDF2_JUGADOR_IDS[p.dni];
    return {
      id: makePlantelId(p.categoria_id, jugadorId),
      inscripcion_equipo_id: makeInscripcionId(p.categoria_id, p.equipo_id),
      categoria_id: p.categoria_id,
      equipo_id: p.equipo_id,
      jugador_id: jugadorId,
      dni: p.dni,
      nombre: p.nombre,
      apellido: p.apellido,
      fecha_nacimiento: p.fecha_nacimiento,
      telefono: p.telefono,
    };
  });

  const baseCounters = {
    faltas_equipo_local: 0,
    faltas_equipo_visitante: 0,
    tiempos_muertos_local: 0,
    tiempos_muertos_visitante: 0,
  };

  const partidos: Partido[] = [
    // Masculino — Zona A, Fecha 1 (finalizados)
    {
      id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      zona_id: zonaMascAId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_regatas'),
      visitante_id: makeInscripcionId(catMascId, 'eq_hindu'),
      fecha_hora: `${pastFecha1Ar}T21:00:00`,
      cancha: 'Cancha 1',
      estado: 'finalizado',
      puntos_local: 78,
      puntos_visitante: 72,
      parciales_json: {
        local: [18, 22, 19, 19],
        visitante: [20, 16, 18, 18],
      },
      cuarto_actual: 4,
      ...baseCounters,
    },
    {
      id: 'partido_f1_sar_vsm',
      categoria_id: catMascId,
      zona_id: zonaMascAId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_sarmiento'),
      visitante_id: makeInscripcionId(catMascId, 'eq_vsm'),
      fecha_hora: `${pastFecha1Ar}T22:30:00`,
      cancha: 'Cancha 1',
      estado: 'finalizado',
      puntos_local: 65,
      puntos_visitante: 70,
      parciales_json: {
        local: [15, 18, 16, 16],
        visitante: [17, 18, 20, 15],
      },
      cuarto_actual: 4,
      ...baseCounters,
    },
    // Masculino — Zona B, escenario de triple empate (ATN, UNS, NAU con 3 pts cada uno)
    // ATN 78 - 70 UNS (+8), UNS 74 - 70 NAU (+4), NAU 72 - 70 ATN (+2) -> mini DIF: ATN +6, UNS -4, NAU -2 => ATN > NAU > UNS
    {
      id: 'partido_zb_f1_atn_uns',
      categoria_id: catMascId,
      zona_id: zonaMascBId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_atletico_norte'),
      visitante_id: makeInscripcionId(catMascId, 'eq_union_sur'),
      fecha_hora: `${pastFecha1Ar}T20:00:00`,
      cancha: 'Cancha 2',
      estado: 'finalizado',
      puntos_local: 78,
      puntos_visitante: 70,
      parciales_json: { local: [20, 18, 22, 18], visitante: [16, 19, 17, 18] },
      cuarto_actual: 4,
      ...baseCounters,
    },
    {
      id: 'partido_zb_f1_uns_nau',
      categoria_id: catMascId,
      zona_id: zonaMascBId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 2,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_union_sur'),
      visitante_id: makeInscripcionId(catMascId, 'eq_nautico'),
      fecha_hora: `${pastFecha1Ar}T21:15:00`,
      cancha: 'Cancha 2',
      estado: 'finalizado',
      puntos_local: 74,
      puntos_visitante: 70,
      parciales_json: { local: [18, 20, 18, 18], visitante: [17, 18, 19, 16] },
      cuarto_actual: 4,
      ...baseCounters,
    },
    {
      id: 'partido_zb_f2_nau_atn',
      categoria_id: catMascId,
      zona_id: zonaMascBId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 3,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_nautico'),
      visitante_id: makeInscripcionId(catMascId, 'eq_atletico_norte'),
      fecha_hora: `${pastFecha1Ar}T22:30:00`,
      cancha: 'Cancha 2',
      estado: 'finalizado',
      puntos_local: 72,
      puntos_visitante: 70,
      parciales_json: { local: [19, 17, 18, 18], visitante: [18, 18, 17, 17] },
      cuarto_actual: 4,
      ...baseCounters,
    },
    // Próximos Partidos: mañana en hora de Argentina (21:00 y 22:30 Masculino, 20:00 Femenino)
    {
      id: 'partido_f2_reg_sar',
      categoria_id: catMascId,
      zona_id: zonaMascAId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 2,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_regatas'),
      visitante_id: makeInscripcionId(catMascId, 'eq_sarmiento'),
      fecha_hora: `${tomorrowAr}T21:00:00`,
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      ...baseCounters,
    },
    {
      id: 'partido_f2_hin_vsm',
      categoria_id: catMascId,
      zona_id: zonaMascAId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 2,
      orden_llave: null,
      local_id: makeInscripcionId(catMascId, 'eq_hindu'),
      visitante_id: makeInscripcionId(catMascId, 'eq_vsm'),
      fecha_hora: `${tomorrowAr}T22:30:00`,
      cancha: 'Cancha 2',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      ...baseCounters,
    },
    {
      id: 'partido_fem_f1_ref_hif',
      categoria_id: catFemId,
      zona_id: zonaFemUnicaId,
      fase: 'regular',
      copa_id: null,
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(catFemId, 'eq_regatas_fem'),
      visitante_id: makeInscripcionId(catFemId, 'eq_hindu_fem'),
      fecha_hora: `${tomorrowAr}T20:00:00`,
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      ...baseCounters,
    },
    // Playoffs Masculino: Semis #1 en Copa de Oro y Semis #1 en Copa de Plata (coexisten)
    {
      id: makePlayoffPartidoId(catMascId, 'oro', 'semis', 1),
      categoria_id: catMascId,
      zona_id: null,
      fase: 'semis',
      copa_id: 'oro',
      numero_fecha: 4,
      orden_llave: 1,
      local_id: makeInscripcionId(catMascId, 'eq_regatas'),
      visitante_id: makeInscripcionId(catMascId, 'eq_atletico_norte'),
      fecha_hora: `${getArgentinaDateKeyWithOffset(10, now)}T21:00:00`,
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      ...baseCounters,
    },
    {
      id: makePlayoffPartidoId(catMascId, 'plata', 'semis', 1),
      categoria_id: catMascId,
      zona_id: null,
      fase: 'semis',
      copa_id: 'plata',
      numero_fecha: 4,
      orden_llave: 1,
      local_id: makeInscripcionId(catMascId, 'eq_sarmiento'),
      visitante_id: makeInscripcionId(catMascId, 'eq_estudiantes'),
      fecha_hora: `${getArgentinaDateKeyWithOffset(10, now)}T22:30:00`,
      cancha: 'Cancha 2',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      ...baseCounters,
    },
  ];

  // Full 6-stat boxscore for partido_f1_reg_hin (per SEED_DATA.md, incl. Julián López -3 VAL)
  const estadisticas: EstadisticaPartido[] = [
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['38111222']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['38111222'],
      equipo_id: 'eq_regatas',
      puntos: 22,
      rebotes: 6,
      asistencias: 5,
      robos: 2,
      tapones: 1,
      valoracion: 26,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['39222333']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['39222333'],
      equipo_id: 'eq_regatas',
      puntos: 16,
      rebotes: 4,
      asistencias: 6,
      robos: 1,
      tapones: 0,
      valoracion: 19,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['40333444']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['40333444'],
      equipo_id: 'eq_regatas',
      puntos: 14,
      rebotes: 9,
      asistencias: 1,
      robos: 0,
      tapones: 3,
      valoracion: 21,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['42555666']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['42555666'],
      equipo_id: 'eq_regatas',
      puntos: 8,
      rebotes: 3,
      asistencias: 2,
      robos: 1,
      tapones: 0,
      valoracion: 9,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['37666777']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['37666777'],
      equipo_id: 'eq_hindu',
      puntos: 19,
      rebotes: 8,
      asistencias: 3,
      robos: 1,
      tapones: 2,
      valoracion: 22,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_reg_hin', SEED_PBKDF2_JUGADOR_IDS['43777888']),
      partido_id: 'partido_f1_reg_hin',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['43777888'],
      equipo_id: 'eq_hindu',
      puntos: 4,
      rebotes: 2,
      asistencias: 0,
      robos: 0,
      tapones: 0,
      valoracion: -3,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_sar_vsm', SEED_PBKDF2_JUGADOR_IDS['44888999']),
      partido_id: 'partido_f1_sar_vsm',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['44888999'],
      equipo_id: 'eq_sarmiento',
      puntos: 18,
      rebotes: 5,
      asistencias: 4,
      robos: 3,
      tapones: 0,
      valoracion: 20,
    },
    {
      id: makeEstadisticaPartidoId('partido_f1_sar_vsm', SEED_PBKDF2_JUGADOR_IDS['45999000']),
      partido_id: 'partido_f1_sar_vsm',
      categoria_id: catMascId,
      jugador_id: SEED_PBKDF2_JUGADOR_IDS['45999000'],
      equipo_id: 'eq_vsm',
      puntos: 21,
      rebotes: 11,
      asistencias: 2,
      robos: 1,
      tapones: 2,
      valoracion: 27,
    },
  ];

  const invitacionesDelegados: SeedDelegateInvite[] = [
    { email: 'delegado.regatas@example.com', equipo_id: 'eq_regatas' },
    { email: 'delegado.regatasfem@example.com', equipo_id: 'eq_regatas_fem' },
  ];

  return {
    torneos,
    categorias,
    zonas,
    equipos,
    inscripciones,
    jugadores,
    planteles,
    plantelesPrivado,
    partidos,
    estadisticas,
    invitacionesDelegados,
  };
}
