import type {
  Categoria,
  Equipo,
  InscripcionEquipo,
  Jugador,
  Partido,
  PlantelJugador,
  PlantelJugadorPrivado,
  PublicTournamentSnapshot,
  Torneo,
  Zona,
} from './types';
import {
  formatNombreCompleto,
  makeInscripcionId,
  makePlantelId,
} from './validation';

/**
 * Precomputed PBKDF2-HMAC-SHA256 (100,000 iterations, salt `ligabase:dni:pbkdf2:v2`)
 * digests for the 9 SEED_DATA DNIs so `buildSeedDataset()` stays synchronous in React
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
};

export interface SeedDataset extends PublicTournamentSnapshot {
  jugadores: Jugador[];
  plantelesPrivado: PlantelJugadorPrivado[];
}

export function buildSeedDataset(): SeedDataset {
  const torneoId = 'torneo_verano_2027';
  const categoriaId = 'cat_verano_2027_primera';
  const zonaId = 'zona_verano_2027_unica';

  const torneos: Torneo[] = [
    {
      id: torneoId,
      nombre: 'Torneo de Verano 2027',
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
  ];

  const categorias: Categoria[] = [
    {
      id: categoriaId,
      torneo_id: torneoId,
      nombre: 'Primera Masculino',
      formato: 'zonas_y_playoffs',
    },
  ];

  const zonas: Zona[] = [
    {
      id: zonaId,
      categoria_id: categoriaId,
      nombre: 'Zona Única',
    },
  ];

  const equipos: Equipo[] = [
    {
      id: 'eq_regatas',
      nombre: 'Club Regatas',
      nombre_corto: 'REG',
      escudo_url: null,
      color_primario: '#1D4ED8',
    },
    {
      id: 'eq_hindu',
      nombre: 'Hindú Club',
      nombre_corto: 'HIN',
      escudo_url: null,
      color_primario: '#15803D',
    },
    {
      id: 'eq_sarmiento',
      nombre: 'Sarmiento Básquet',
      nombre_corto: 'SAR',
      escudo_url: null,
      color_primario: '#B91C1C',
    },
    {
      id: 'eq_vsm',
      nombre: 'Villa San Martín',
      nombre_corto: 'VSM',
      escudo_url: null,
      color_primario: '#0F172A',
    },
  ];

  const inscripciones: InscripcionEquipo[] = equipos.map((eq) => ({
    id: makeInscripcionId(categoriaId, eq.id),
    categoria_id: categoriaId,
    zona_id: zonaId,
    equipo_id: eq.id,
    estado: 'aprobado',
    monto_inscripcion_pactado: 0,
  }));

  const rawPlayers: Array<{
    dni: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: string;
    telefono: string;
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
      equipo_id: 'eq_vsm',
      dorsal: 12,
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
      id: makePlantelId(categoriaId, jugadorId),
      inscripcion_equipo_id: makeInscripcionId(categoriaId, p.equipo_id),
      categoria_id: categoriaId,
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
      id: makePlantelId(categoriaId, jugadorId),
      inscripcion_equipo_id: makeInscripcionId(categoriaId, p.equipo_id),
      categoria_id: categoriaId,
      equipo_id: p.equipo_id,
      jugador_id: jugadorId,
      dni: p.dni,
      nombre: p.nombre,
      apellido: p.apellido,
      fecha_nacimiento: p.fecha_nacimiento,
      telefono: p.telefono,
    };
  });

  const partidos: Partido[] = [
    {
      id: 'partido_f1_reg_hin',
      categoria_id: categoriaId,
      zona_id: zonaId,
      fase: 'regular',
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(categoriaId, 'eq_regatas'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_hindu'),
      fecha_hora: '2027-01-14T21:00:00',
      cancha: 'Cancha 1',
      estado: 'finalizado',
      puntos_local: 78,
      puntos_visitante: 72,
      parciales_json: {
        local: [18, 22, 19, 19],
        visitante: [20, 16, 18, 18],
      },
      cuarto_actual: 4,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
    {
      id: 'partido_f1_sar_vsm',
      categoria_id: categoriaId,
      zona_id: zonaId,
      fase: 'regular',
      numero_fecha: 1,
      orden_llave: null,
      local_id: makeInscripcionId(categoriaId, 'eq_sarmiento'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_vsm'),
      fecha_hora: '2027-01-14T22:30:00',
      cancha: 'Cancha 1',
      estado: 'finalizado',
      puntos_local: 65,
      puntos_visitante: 70,
      parciales_json: {
        local: [15, 18, 16, 16],
        visitante: [17, 18, 20, 15],
      },
      cuarto_actual: 4,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
    {
      id: 'partido_f2_reg_sar',
      categoria_id: categoriaId,
      zona_id: zonaId,
      fase: 'regular',
      numero_fecha: 2,
      orden_llave: null,
      local_id: makeInscripcionId(categoriaId, 'eq_regatas'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_sarmiento'),
      fecha_hora: '2027-01-21T21:00:00',
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
    {
      id: 'partido_f2_hin_vsm',
      categoria_id: categoriaId,
      zona_id: zonaId,
      fase: 'regular',
      numero_fecha: 2,
      orden_llave: null,
      local_id: makeInscripcionId(categoriaId, 'eq_hindu'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_vsm'),
      fecha_hora: '2027-01-21T21:30:00',
      cancha: 'Cancha 2',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
    {
      id: `playoff__${categoriaId}__cuartos__1`,
      categoria_id: categoriaId,
      zona_id: null,
      fase: 'cuartos',
      numero_fecha: 2,
      orden_llave: 1,
      local_id: makeInscripcionId(categoriaId, 'eq_regatas'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_sarmiento'),
      fecha_hora: '2027-02-10T21:00:00',
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
    {
      id: `playoff__${categoriaId}__cuartos__2`,
      categoria_id: categoriaId,
      zona_id: null,
      fase: 'cuartos',
      numero_fecha: 2,
      orden_llave: 2,
      local_id: makeInscripcionId(categoriaId, 'eq_vsm'),
      visitante_id: makeInscripcionId(categoriaId, 'eq_hindu'),
      fecha_hora: '2027-02-10T22:30:00',
      cancha: 'Cancha 1',
      estado: 'programado',
      puntos_local: null,
      puntos_visitante: null,
      parciales_json: null,
      cuarto_actual: 1,
      faltas_equipo_local: 0,
      faltas_equipo_visitante: 0,
      tiempos_muertos_local: 0,
      tiempos_muertos_visitante: 0,
    },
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
  };
}
