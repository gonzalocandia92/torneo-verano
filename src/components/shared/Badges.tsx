import React from 'react';
import type { PartidoEstado, TorneoEstado } from '../../domain/types';

/**
 * Mandatory CONF badge per DESIGN_SYSTEM.md §3:
 * High-contrast amber (#F59E0B) with bold white 11px uppercase rounded-full label.
 */
export const ConfBadge: React.FC = () => (
  <span
    className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold uppercase tracking-wide leading-none whitespace-nowrap shrink-0 print:border print:border-slate-900 print:bg-amber-100 print:text-slate-950"
    title="Jugador Confederado (máx. 3 simultáneos en cancha)"
  >
    CONF
  </span>
);

/**
 * Discrete W.O. badge per DESIGN_SYSTEM.md §3.
 */
export const WoBadge: React.FC = () => (
  <span
    className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-50 text-red-800 border border-red-200 text-[10px] font-bold uppercase tracking-wide leading-none whitespace-nowrap shrink-0"
    title="Partido definido por No Presentación (Walkover)"
  >
    W.O.
  </span>
);

export const MATCH_STATUS_LABEL: Record<PartidoEstado, string> = {
  programado: 'Programado',
  en_vivo: 'En vivo',
  finalizado: 'Finalizado',
  postergado: 'Postergado',
  wo_local: 'W.O. Local',
  wo_visitante: 'W.O. Visitante',
};

export const MATCH_STATUS_COLOR: Record<PartidoEstado, string> = {
  programado: 'text-blue-700',
  en_vivo: 'text-red-600',
  finalizado: 'text-slate-700',
  postergado: 'text-amber-700',
  wo_local: 'text-red-800',
  wo_visitante: 'text-red-800',
};

export const TORNEO_ESTADO_LABEL: Record<TorneoEstado, string> = {
  borrador: 'Borrador',
  inscripcion: 'Inscripción',
  en_curso: 'En curso',
  finalizado: 'Finalizado',
};
