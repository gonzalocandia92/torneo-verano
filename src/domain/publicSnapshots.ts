import type {
  Categoria,
  Equipo,
  EstadisticaPartido,
  InscripcionEquipo,
  Partido,
  PlantelJugador,
  PublicEquiposDoc,
  PublicIndexDoc,
  PublicStatLine,
  PublicStatsDoc,
  PublicTorneoDoc,
  PublicTorneoSummary,
  PublicTournamentSnapshot,
  Torneo,
  Zona,
} from './types';
import { resolveTemaVisual } from './theme';

export function toPublicTorneoSummary(torneo: Torneo): PublicTorneoSummary {
  return {
    id: torneo.id,
    nombre: torneo.nombre,
    slug: torneo.slug,
    estado: torneo.estado,
    logo_url: torneo.logo_url ?? null,
  };
}

export function buildPublicIndexMap(torneos: Torneo[]): Record<string, PublicTorneoSummary> {
  const map: Record<string, PublicTorneoSummary> = {};
  for (const t of torneos) {
    map[t.id] = toPublicTorneoSummary(t);
  }
  return map;
}

export function buildPublicEquiposMap(equipos: Equipo[]): Record<string, Equipo> {
  const map: Record<string, Equipo> = {};
  for (const e of equipos) {
    map[e.id] = {
      id: e.id,
      nombre: e.nombre,
      nombre_corto: e.nombre_corto,
      escudo_url: e.escudo_url ?? null,
      color_primario: e.color_primario,
      descripcion: e.descripcion ?? null,
    };
  }
  return map;
}

export function buildPublicTorneoPayload(params: {
  torneo: Torneo;
  categorias: Categoria[];
  zonas: Zona[];
  inscripciones: InscripcionEquipo[];
  partidos: Partido[];
}): Omit<PublicTorneoDoc, 'actualizado_en'> {
  const catIds = new Set<string>();
  const categorias: Record<string, Categoria> = {};
  for (const c of params.categorias) {
    if (c.torneo_id === params.torneo.id) {
      categorias[c.id] = {
        ...c,
        copas_playoff: { ...(c.copas_playoff ?? {}) },
      };
      catIds.add(c.id);
    }
  }

  const zonas: Record<string, Zona> = {};
  for (const z of params.zonas) {
    if (catIds.has(z.categoria_id)) {
      zonas[z.id] = { ...z };
    }
  }

  const inscripciones: Record<string, InscripcionEquipo> = {};
  for (const ins of params.inscripciones) {
    if (catIds.has(ins.categoria_id)) {
      inscripciones[ins.id] = { ...ins };
    }
  }

  const partidos: Record<string, Partido> = {};
  for (const p of params.partidos) {
    if (catIds.has(p.categoria_id)) {
      partidos[p.id] = {
        ...p,
        copa_id: p.copa_id ?? null,
      };
    }
  }

  return {
    torneo: {
      ...params.torneo,
      max_jugadores_plantel: params.torneo.max_jugadores_plantel ?? null,
      tema_visual: resolveTemaVisual(params.torneo.tema_visual),
    },
    categorias,
    zonas,
    inscripciones,
    partidos,
  };
}

export function buildPublicStatsPayload(params: {
  categoriaId: string;
  estadisticas: EstadisticaPartido[];
  planteles: PlantelJugador[];
}): Omit<PublicStatsDoc, 'actualizado_en'> {
  const plantelByJugador = new Map<string, PlantelJugador>();
  for (const pl of params.planteles) {
    if (pl.categoria_id === params.categoriaId) {
      plantelByJugador.set(pl.jugador_id, pl);
    }
  }

  const partidos: Record<string, PublicStatLine[]> = {};
  for (const stat of params.estadisticas) {
    if (stat.categoria_id !== params.categoriaId) continue;
    const pl = plantelByJugador.get(stat.jugador_id);
    const list = partidos[stat.partido_id] ?? [];
    list.push({
      jugador_id: stat.jugador_id,
      nombre_completo: pl?.nombre_completo ?? 'Jugador',
      dorsal: pl?.dorsal ?? null,
      equipo_id: stat.equipo_id,
      puntos: stat.puntos ?? 0,
      rebotes: stat.rebotes ?? 0,
      asistencias: stat.asistencias ?? 0,
      robos: stat.robos ?? 0,
      tapones: stat.tapones ?? 0,
      valoracion: stat.valoracion ?? 0,
    });
    partidos[stat.partido_id] = list;
  }

  return {
    categoria_id: params.categoriaId,
    partidos,
  };
}

export function latestIsoTimestamp(timestamps: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const ts of timestamps) {
    if (!ts) continue;
    const ms = Date.parse(ts);
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      best = ts;
    }
  }
  return best;
}

/**
 * Converts map-indexed public snapshot docs (`_index`, `_equipos`, and one or more
 * `{torneoId}` docs) into the normalized `PublicTournamentSnapshot` consumed by the UI.
 * Never loads or populates `planteles` (rosters are fetched lazily per team).
 */
export function publicDocsToSnapshot(params: {
  indexDoc: PublicIndexDoc | null;
  equiposDoc: PublicEquiposDoc | null;
  torneoDocs: PublicTorneoDoc[];
}): PublicTournamentSnapshot {
  const torneoIndex = params.indexDoc
    ? Object.values(params.indexDoc.torneos).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    : [];

  const equipos = params.equiposDoc
    ? Object.values(params.equiposDoc.equipos)
        .map((e) => ({
          ...e,
          escudo_url: e.escudo_url ?? null,
          descripcion: e.descripcion ?? null,
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    : [];

  const torneos: Torneo[] = [];
  const categorias: Categoria[] = [];
  const zonas: Zona[] = [];
  const inscripciones: InscripcionEquipo[] = [];
  const partidos: Partido[] = [];
  const timestamps: Array<string | null | undefined> = [
    params.indexDoc?.actualizado_en,
    params.equiposDoc?.actualizado_en,
  ];

  for (const doc of params.torneoDocs) {
    torneos.push({
      ...doc.torneo,
      max_jugadores_plantel: doc.torneo.max_jugadores_plantel ?? null,
      tema_visual: resolveTemaVisual(doc.torneo.tema_visual),
    });
    categorias.push(
      ...Object.values(doc.categorias).map((c) => ({
        ...c,
        copas_playoff: { ...(c.copas_playoff ?? {}) },
      }))
    );
    zonas.push(...Object.values(doc.zonas));
    inscripciones.push(...Object.values(doc.inscripciones));
    partidos.push(
      ...Object.values(doc.partidos).map((p) => ({
        ...p,
        copa_id: p.copa_id ?? null,
      }))
    );
    timestamps.push(doc.actualizado_en);
  }

  torneos.sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));

  return {
    torneos,
    torneoIndex,
    categorias,
    zonas,
    equipos,
    inscripciones,
    planteles: [],
    partidos,
    actualizado_en: latestIsoTimestamp(timestamps),
  };
}

/**
 * Merges a newly fetched `PublicTorneoDoc` into an existing `PublicTournamentSnapshot`
 * (replacing any previous copy of that tournament's data cleanly).
 */
export function mergeTorneoDocIntoSnapshot(
  prev: PublicTournamentSnapshot,
  torneoDoc: PublicTorneoDoc
): PublicTournamentSnapshot {
  const torneoId = torneoDoc.torneo.id;
  const oldCatIds = new Set(
    prev.categorias.filter((c) => c.torneo_id === torneoId).map((c) => c.id)
  );

  const normalizedTorneo: Torneo = {
    ...torneoDoc.torneo,
    max_jugadores_plantel: torneoDoc.torneo.max_jugadores_plantel ?? null,
    tema_visual: resolveTemaVisual(torneoDoc.torneo.tema_visual),
  };

  const torneos = [
    ...prev.torneos.filter((t) => t.id !== torneoId),
    normalizedTorneo,
  ].sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));

  const categorias = [
    ...prev.categorias.filter((c) => c.torneo_id !== torneoId),
    ...Object.values(torneoDoc.categorias).map((c) => ({
      ...c,
      copas_playoff: { ...(c.copas_playoff ?? {}) },
    })),
  ];

  const zonas = [
    ...prev.zonas.filter((z) => !oldCatIds.has(z.categoria_id)),
    ...Object.values(torneoDoc.zonas),
  ];

  const inscripciones = [
    ...prev.inscripciones.filter((i) => !oldCatIds.has(i.categoria_id)),
    ...Object.values(torneoDoc.inscripciones),
  ];

  const partidos = [
    ...prev.partidos.filter((p) => !oldCatIds.has(p.categoria_id)),
    ...Object.values(torneoDoc.partidos).map((p) => ({
      ...p,
      copa_id: p.copa_id ?? null,
    })),
  ];

  return {
    ...prev,
    torneos,
    categorias,
    zonas,
    inscripciones,
    partidos,
    actualizado_en: latestIsoTimestamp([prev.actualizado_en, torneoDoc.actualizado_en]),
  };
}
