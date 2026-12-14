import type { Partido } from './types';

export const ARGENTINA_TIMEZONE = 'America/Argentina/Buenos_Aires';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export interface WallClockParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dateKey: string; // YYYY-MM-DD
  wallMs: number; // Date.UTC(year, month-1, day, hour, minute, second)
}

/**
 * Computes the current wall-clock date/time in Argentina (`America/Argentina/Buenos_Aires`)
 * via `Intl.DateTimeFormat`, completely independent of the user's device timezone.
 */
export function getArgentinaNowParts(now: Date = new Date()): WallClockParts {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: ARGENTINA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = dtf.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour') % 24;
  const minute = pick('minute');
  const second = pick('second');
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const wallMs = Date.UTC(year, month - 1, day, hour, minute, second);

  return { year, month, day, hour, minute, second, dateKey, wallMs };
}

/**
 * Parses `fecha_hora` (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`, stored without timezone)
 * strictly as Argentina local wall-clock time (`America/Argentina/Buenos_Aires`).
 */
export function parseArgentinaFechaHora(fechaHora: string): WallClockParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(fechaHora.trim());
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
  const dateKey = `${match[1]}-${match[2]}-${match[3]}`;
  return { year, month, day, hour, minute, second, dateKey, wallMs };
}

/**
 * Returns `YYYY-MM-DD` for `today + offsetDays` in Argentina time.
 */
export function getArgentinaDateKeyWithOffset(offsetDays = 0, now: Date = new Date()): string {
  const arNow = getArgentinaNowParts(now);
  const shifted = new Date(Date.UTC(arNow.year, arNow.month - 1, arNow.day + offsetDays));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface UpcomingMatchesResult {
  mode: 'next_48h' | 'next_date' | 'empty';
  dateKey: string | null;
  matches: Partido[];
}

/**
 * Selects the upcoming `programado` matches for the "Próximos Partidos" block:
 * - First returns all matches of `categoriaId` starting within the next 48 hours (Argentina time).
 * - If none fall within 48h, returns all matches of the next scheduled date (`YYYY-MM-DD`) in Argentina time.
 * - Sorted chronologically by Argentina start time.
 */
export function selectUpcomingMatches(
  partidos: Partido[],
  categoriaId: string,
  now: Date = new Date()
): UpcomingMatchesResult {
  const arNow = getArgentinaNowParts(now);
  const windowStartMs = arNow.wallMs - THREE_HOURS_MS;
  const limit48hMs = arNow.wallMs + FORTY_EIGHT_HOURS_MS;

  const upcoming = partidos
    .filter((p) => p.categoria_id === categoriaId && p.estado === 'programado')
    .map((p) => ({ partido: p, parsed: parseArgentinaFechaHora(p.fecha_hora) }))
    .filter(
      (item): item is { partido: Partido; parsed: WallClockParts } =>
        item.parsed !== null && item.parsed.wallMs >= windowStartMs
    )
    .sort((a, b) => {
      if (a.parsed.wallMs !== b.parsed.wallMs) return a.parsed.wallMs - b.parsed.wallMs;
      const canchaDiff = a.partido.cancha.localeCompare(b.partido.cancha, 'es');
      if (canchaDiff !== 0) return canchaDiff;
      return a.partido.id.localeCompare(b.partido.id);
    });

  if (upcoming.length === 0) {
    return { mode: 'empty', dateKey: null, matches: [] };
  }

  const in48h = upcoming.filter((item) => item.parsed.wallMs <= limit48hMs);
  if (in48h.length > 0) {
    return {
      mode: 'next_48h',
      dateKey: null,
      matches: in48h.map((i) => i.partido),
    };
  }

  const nextDateKey = upcoming[0].parsed.dateKey;
  const onNextDate = upcoming.filter((item) => item.parsed.dateKey === nextDateKey);
  return {
    mode: 'next_date',
    dateKey: nextDateKey,
    matches: onNextDate.map((i) => i.partido),
  };
}

const WEEKDAY_NAMES_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function formatArgentinaUpcomingLabel(
  fechaHora: string,
  now: Date = new Date()
): { dayLabel: string; timeLabel: string } {
  const parsed = parseArgentinaFechaHora(fechaHora);
  if (!parsed) return { dayLabel: fechaHora, timeLabel: '' };

  const todayKey = getArgentinaDateKeyWithOffset(0, now);
  const tomorrowKey = getArgentinaDateKeyWithOffset(1, now);
  const dd = String(parsed.day).padStart(2, '0');
  const mm = String(parsed.month).padStart(2, '0');
  const timeLabel = `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')} hs`;

  if (parsed.dateKey === todayKey) {
    return { dayLabel: `Hoy ${dd}/${mm}`, timeLabel };
  }
  if (parsed.dateKey === tomorrowKey) {
    return { dayLabel: `Mañana ${dd}/${mm}`, timeLabel };
  }
  const weekday = WEEKDAY_NAMES_ES[new Date(parsed.wallMs).getUTCDay()];
  return { dayLabel: `${weekday} ${dd}/${mm}`, timeLabel };
}
