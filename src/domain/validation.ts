import type {
  ParcialesPartido,
  PartidoEstado,
  PlantelJugador,
  Torneo,
  TorneoEstado,
} from './types';
import {
  deriveJugadorIdFromDni,
  isValidEmailKey,
  isValidJugadorId,
  normalizeEmailKey,
} from './hash';

export {
  deriveJugadorIdFromDni,
  isValidEmailKey,
  isValidJugadorId,
  normalizeEmailKey,
};

export function normalizeDni(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function isValidDni(dni: string): boolean {
  return /^[0-9]{6,12}$/.test(dni);
}

export function formatNombreCompleto(nombre: string, apellido: string): string {
  return `${nombre.trim()} ${apellido.trim()}`.replace(/\s+/g, ' ').trim().slice(0, 160);
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return true;
  const trimmed = raw.trim();
  if (trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2 && slug.length <= 80;
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}

export function isValidDorsal(dorsal: number): boolean {
  return Number.isInteger(dorsal) && dorsal >= 0 && dorsal <= 99;
}

export function makeInscripcionId(categoriaId: string, equipoId: string): string {
  return `${categoriaId}__${equipoId}`;
}

export function makePlantelId(categoriaId: string, jugadorId: string): string {
  return `${categoriaId}__${jugadorId}`;
}

export interface MatchResultInput {
  estado: PartidoEstado;
  puntos_local: number | null;
  puntos_visitante: number | null;
  parciales_json: ParcialesPartido | null;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function getSuggestedWoScore(estado: PartidoEstado): { local: number; visitante: number } | null {
  if (estado === 'wo_local') {
    return { local: 20, visitante: 0 };
  }
  if (estado === 'wo_visitante') {
    return { local: 0, visitante: 20 };
  }
  return null;
}

export function validateMatchResult(input: MatchResultInput): ValidationResult {
  const { estado, puntos_local, puntos_visitante, parciales_json } = input;

  if (estado === 'finalizado' || estado === 'wo_local' || estado === 'wo_visitante') {
    if (
      puntos_local === null ||
      puntos_visitante === null ||
      !Number.isInteger(puntos_local) ||
      !Number.isInteger(puntos_visitante)
    ) {
      return {
        valid: false,
        error: 'Ingresá puntajes enteros para ambos equipos antes de guardar el resultado.',
      };
    }

    if (puntos_local < 0 || puntos_visitante < 0 || puntos_local > 300 || puntos_visitante > 300) {
      return {
        valid: false,
        error: 'Los puntajes deben ser enteros entre 0 y 300.',
      };
    }

    if (puntos_local === puntos_visitante) {
      return {
        valid: false,
        error: 'No existen empates en básquet: el marcador final debe tener un ganador.',
      };
    }

    if (estado === 'wo_local' && puntos_local <= puntos_visitante) {
      return {
        valid: false,
        error: 'En un W.O. a favor del local, el local debe tener mayor puntaje (ej. 20 - 0).',
      };
    }

    if (estado === 'wo_visitante' && puntos_visitante <= puntos_local) {
      return {
        valid: false,
        error: 'En un W.O. a favor del visitante, el visitante debe tener mayor puntaje (ej. 0 - 20).',
      };
    }
  }

  if (parciales_json !== null) {
    const { local, visitante } = parciales_json;
    if (local.length === 0 || local.length !== visitante.length || local.length > 8) {
      return {
        valid: false,
        error: 'Los parciales por cuarto deben tener la misma cantidad de cuartos (1 a 8) para ambos equipos.',
      };
    }
    const allValid = [...local, ...visitante].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 100
    );
    if (!allValid) {
      return {
        valid: false,
        error: 'Cada parcial por cuarto debe ser un número entero entre 0 y 100.',
      };
    }
  }

  return { valid: true };
}

export function checkRosterConflictByJugadorId(
  plantelesInCategory: PlantelJugador[],
  jugadorId: string,
  targetInscripcionId: string
): PlantelJugador | null {
  const existing = plantelesInCategory.find((p) => p.jugador_id === jugadorId);
  if (!existing) return null;
  if (existing.inscripcion_equipo_id === targetInscripcionId) return null;
  return existing;
}

export async function checkRosterDniConflict(
  plantelesInCategory: PlantelJugador[],
  jugadorDni: string,
  targetInscripcionId: string
): Promise<PlantelJugador | null> {
  const jugadorId = await deriveJugadorIdFromDni(jugadorDni);
  return checkRosterConflictByJugadorId(plantelesInCategory, jugadorId, targetInscripcionId);
}

export function isRosterDeadlinePassed(
  fechaLimiteLista: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!fechaLimiteLista) return false;
  const deadline = new Date(fechaLimiteLista);
  if (Number.isNaN(deadline.getTime())) return false;
  return now.getTime() > deadline.getTime();
}

const ARGENTINA_UTC_OFFSET_MS = -3 * 60 * 60 * 1000;

export function formatDeadlineDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const ar = new Date(d.getTime() + ARGENTINA_UTC_OFFSET_MS);
  const dd = String(ar.getUTCDate()).padStart(2, '0');
  const mm = String(ar.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ar.getUTCFullYear();
  const hh = String(ar.getUTCHours()).padStart(2, '0');
  const min = String(ar.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ar = new Date(d.getTime() + ARGENTINA_UTC_OFFSET_MS);
  const yyyy = String(ar.getUTCFullYear()).padStart(4, '0');
  const mm = String(ar.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ar.getUTCDate()).padStart(2, '0');
  const hh = String(ar.getUTCHours()).padStart(2, '0');
  const min = String(ar.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function fromDatetimeLocalValue(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const wallMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  // Convert Argentina local wall clock (UTC-3) to exact UTC instant
  const utcMs = wallMs - ARGENTINA_UTC_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function isReservedPublicSnapshotId(id: string): boolean {
  return id === '_index' || id === '_equipos';
}

const ESTADO_PRIORITY: Record<TorneoEstado, number> = {
  en_curso: 0,
  inscripcion: 1,
  finalizado: 2,
  borrador: 3,
};

export function selectDefaultTournament<
  T extends Pick<Torneo, 'id' | 'estado'> & { fecha_inicio?: string; nombre?: string },
>(torneos: T[]): T | null {
  if (torneos.length === 0) return null;
  const sorted = [...torneos].sort((a, b) => {
    const prioDiff = ESTADO_PRIORITY[a.estado] - ESTADO_PRIORITY[b.estado];
    if (prioDiff !== 0) return prioDiff;
    if (a.fecha_inicio && b.fecha_inicio) {
      const dateDiff = b.fecha_inicio.localeCompare(a.fecha_inicio);
      if (dateDiff !== 0) return dateDiff;
    }
    return (a.nombre ?? a.id).localeCompare(b.nombre ?? b.id, 'es');
  });
  return sorted[0];
}

export function formatMatchDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const dayName = days[d.getDay()];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dayName} ${dd}/${mm} · ${hh}:${min}`;
}

export function formatParciales(parciales: ParcialesPartido | null): string | null {
  if (!parciales || parciales.local.length === 0) return null;
  return parciales.local
    .map((ptsLocal, idx) => `${ptsLocal}-${parciales.visitante[idx] ?? 0}`)
    .join(' | ');
}
