import type { Partido, PartidoFase } from './types';

export type PlayoffFase = 'octavos' | 'cuartos' | 'semis' | 'tercer_puesto' | 'final';

export const MAX_COPAS_PLAYOFF = 4;
export const MAX_COPA_ID_LENGTH = 20;
export const MAX_COPA_NOMBRE_LENGTH = 30;

export interface PlayoffFaseMeta {
  fase: PlayoffFase;
  label: string;
  shortLabel: string;
  maxSlots: number;
  roundOrder: number;
}

export const PLAYOFF_FASE_LIST: PlayoffFase[] = [
  'octavos',
  'cuartos',
  'semis',
  'tercer_puesto',
  'final',
];

export const MAIN_BRACKET_FASES: PlayoffFase[] = ['octavos', 'cuartos', 'semis', 'final'];

export const PLAYOFF_FASE_CONFIG: Record<PlayoffFase, PlayoffFaseMeta> = {
  octavos: {
    fase: 'octavos',
    label: 'Octavos de Final',
    shortLabel: 'Octavos',
    maxSlots: 8,
    roundOrder: 1,
  },
  cuartos: {
    fase: 'cuartos',
    label: 'Cuartos de Final',
    shortLabel: 'Cuartos',
    maxSlots: 4,
    roundOrder: 2,
  },
  semis: {
    fase: 'semis',
    label: 'Semifinales',
    shortLabel: 'Semis',
    maxSlots: 2,
    roundOrder: 3,
  },
  final: {
    fase: 'final',
    label: 'Final',
    shortLabel: 'Final',
    maxSlots: 1,
    roundOrder: 4,
  },
  tercer_puesto: {
    fase: 'tercer_puesto',
    label: '3er Puesto',
    shortLabel: '3er Puesto',
    maxSlots: 1,
    roundOrder: 5,
  },
};

export function slugifyCopaId(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/^copa\s+de\s+/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_COPA_ID_LENGTH);
}

export function isValidCopaId(copaId: string | null | undefined): copaId is string {
  if (typeof copaId !== 'string') return false;
  return (
    copaId.length >= 1 &&
    copaId.length <= MAX_COPA_ID_LENGTH &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(copaId)
  );
}

export function isValidCopaNombre(nombre: string): boolean {
  const trimmed = nombre.trim();
  return trimmed.length >= 1 && trimmed.length <= MAX_COPA_NOMBRE_LENGTH;
}

export function isPlayoffFase(fase: PartidoFase): fase is PlayoffFase {
  return fase !== 'regular';
}

export function isValidOrdenLlave(
  fase: PartidoFase,
  ordenLlave: number | null | undefined
): boolean {
  if (fase === 'regular') {
    return ordenLlave === null || ordenLlave === undefined;
  }
  if (typeof ordenLlave !== 'number' || !Number.isInteger(ordenLlave)) {
    return false;
  }
  const max = PLAYOFF_FASE_CONFIG[fase].maxSlots;
  return ordenLlave >= 1 && ordenLlave <= max;
}

/**
 * Deterministic Firestore document ID enforcing UNIQUE(categoria_id, copa_id, fase, orden_llave)
 * for playoff matches at the database and security-rules layer.
 */
export function makePlayoffPartidoId(
  categoriaId: string,
  copaId: string,
  fase: PlayoffFase,
  ordenLlave: number
): string {
  return `playoff__${categoriaId}__${copaId}__${fase}__${ordenLlave}`;
}

export function checkPlayoffSlotConflict(
  partidosInCategory: Partido[],
  copaId: string,
  fase: PlayoffFase,
  ordenLlave: number,
  excludePartidoId?: string
): Partido | null {
  return (
    partidosInCategory.find(
      (p) =>
        p.copa_id === copaId &&
        p.fase === fase &&
        p.orden_llave === ordenLlave &&
        p.id !== excludePartidoId
    ) ?? null
  );
}

export function formatPartidoFaseLabel(
  partido: Pick<Partido, 'fase' | 'numero_fecha' | 'orden_llave' | 'copa_id'>,
  copasPlayoff?: Record<string, string>
): string {
  if (!isPlayoffFase(partido.fase)) {
    return `Fecha ${partido.numero_fecha}`;
  }
  const meta = PLAYOFF_FASE_CONFIG[partido.fase];
  const faseText =
    meta.maxSlots === 1 || !partido.orden_llave
      ? meta.label
      : `${meta.label} · Llave #${partido.orden_llave}`;

  const copaName = partido.copa_id ? copasPlayoff?.[partido.copa_id] : null;
  return copaName ? `${copaName} · ${faseText}` : faseText;
}

export function getPlayoffWinnerId(partido: Partido): string | null {
  if (partido.estado === 'wo_local') return partido.local_id;
  if (partido.estado === 'wo_visitante') return partido.visitante_id;
  if (
    partido.estado === 'finalizado' &&
    partido.puntos_local !== null &&
    partido.puntos_visitante !== null
  ) {
    if (partido.puntos_local > partido.puntos_visitante) return partido.local_id;
    if (partido.puntos_visitante > partido.puntos_local) return partido.visitante_id;
  }
  return null;
}

export interface BracketSlot {
  fase: PlayoffFase;
  ordenLlave: number;
  partido: Partido | null;
}

export interface BracketRoundColumn {
  fase: PlayoffFase;
  label: string;
  shortLabel: string;
  slots: BracketSlot[];
}

export interface PlayoffBracketStructure {
  hasPlayoffs: boolean;
  rounds: BracketRoundColumn[];
  thirdPlaceMatch: Partido | null;
  championInscripcionId: string | null;
}

/**
 * Builds a deterministic, responsive bracket structure for a category (optionally scoped to `copaId`).
 * Includes columns from the earliest populated main phase (octavos/cuartos/semis/final)
 * through Final, filling unscheduled slots with null placeholders so bracket lines align.
 */
export function buildPlayoffBracket(
  partidosInCategory: Partido[],
  copaId?: string | null
): PlayoffBracketStructure {
  const playoffMatches = partidosInCategory.filter((p) => {
    if (!isPlayoffFase(p.fase)) return false;
    if (copaId !== undefined && copaId !== null) {
      return p.copa_id === copaId;
    }
    return true;
  });

  if (playoffMatches.length === 0) {
    return {
      hasPlayoffs: false,
      rounds: [],
      thirdPlaceMatch: null,
      championInscripcionId: null,
    };
  }

  const thirdPlaceMatch = playoffMatches.find((p) => p.fase === 'tercer_puesto') ?? null;

  const mainMatches = playoffMatches.filter((p) => p.fase !== 'tercer_puesto');
  let earliestIdx = MAIN_BRACKET_FASES.length - 1;
  for (const m of mainMatches) {
    const idx = MAIN_BRACKET_FASES.indexOf(m.fase as PlayoffFase);
    if (idx !== -1 && idx < earliestIdx) {
      earliestIdx = idx;
    }
  }

  const rounds: BracketRoundColumn[] =
    mainMatches.length === 0
      ? []
      : MAIN_BRACKET_FASES.slice(earliestIdx).map((fase) => {
          const meta = PLAYOFF_FASE_CONFIG[fase];
          const matchesBySlot = new Map<number, Partido>();
          for (const m of mainMatches) {
            if (m.fase === fase && typeof m.orden_llave === 'number') {
              matchesBySlot.set(m.orden_llave, m);
            }
          }
          const slots: BracketSlot[] = [];
          for (let slot = 1; slot <= meta.maxSlots; slot += 1) {
            slots.push({
              fase,
              ordenLlave: slot,
              partido: matchesBySlot.get(slot) ?? null,
            });
          }
          return {
            fase,
            label: meta.label,
            shortLabel: meta.shortLabel,
            slots,
          };
        });

  const finalMatch = mainMatches.find((p) => p.fase === 'final') ?? null;
  const championInscripcionId = finalMatch ? getPlayoffWinnerId(finalMatch) : null;

  return {
    hasPlayoffs: true,
    rounds,
    thirdPlaceMatch,
    championInscripcionId,
  };
}
