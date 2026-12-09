import React, { useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { Equipo, InscripcionEquipo, Partido, Torneo, Zona } from '../../domain/types';
import { calculateStandings } from '../../domain/standings';
import { TeamAvatar } from '../shared/TeamAvatar';

interface StandingsViewProps {
  torneo: Torneo;
  categoriaId: string;
  zonas: Zona[];
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  partidos: Partido[];
  onSelectTeam: (inscripcionId: string) => void;
}

export const StandingsView: React.FC<StandingsViewProps> = ({
  torneo,
  categoriaId,
  zonas,
  inscripciones,
  equipos,
  partidos,
  onSelectTeam,
}) => {
  const [selectedZonaId, setSelectedZonaId] = useState<string>('');
  const activeZonaId =
    zonas.find((z) => z.id === selectedZonaId)?.id ?? zonas[0]?.id ?? null;

  const standings = useMemo(
    () =>
      calculateStandings({
        inscripciones,
        equipos,
        partidos,
        scoring: torneo,
        categoriaId,
        zonaId: activeZonaId,
      }),
    [inscripciones, equipos, partidos, torneo, categoriaId, activeZonaId]
  );

  const activeZona = zonas.find((z) => z.id === activeZonaId);

  return (
    <section className="space-y-5" aria-label="Tabla de Posiciones">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Tabla de Posiciones
            {activeZona ? ` · ${activeZona.nombre}` : ''}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Sistema FIBA ({torneo.pts_victoria} victoria · {torneo.pts_derrota} derrota ·{' '}
            {torneo.pts_wo} W.O.) · Desempate recursivo FIBA: PTS → Mini-tabla (PTS / DIF / PF) → DIF general → PF
          </p>
        </div>

        {zonas.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Zonas">
            {zonas.map((z) => {
              const active = activeZonaId === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedZonaId(z.id)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--color-primario)',
                          color: 'var(--color-primario-fg)',
                        }
                      : undefined
                  }
                  className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? ''
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {z.nombre}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {standings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Trophy className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-800">Sin equipos inscriptos</h3>
          <p className="text-sm text-slate-500">
            Todavía no hay equipos aprobados en esta zona.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--color-secundario)',
                    color: 'var(--color-secundario-fg)',
                  }}
                >
                  <th scope="col" className="py-3 pl-3 sm:pl-4 pr-1.5 w-8 text-center">
                    #
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2">
                    Equipo
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    PJ
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    PG
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    PP
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    PF
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    PC
                  </th>
                  <th scope="col" className="py-3 px-1.5 sm:px-2 text-right tabular-nums">
                    DIF
                  </th>
                  <th scope="col" className="py-3 pl-1.5 sm:pl-2 pr-3 sm:pr-4 text-right tabular-nums font-bold">
                    PTS
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {standings.map((row) => (
                  <tr
                    key={row.inscripcion_id}
                    className="hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="py-3 pl-3 sm:pl-4 pr-1.5 text-center font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {row.posicion}
                    </td>
                    <td className="py-2.5 px-1.5 sm:px-2">
                      <button
                        type="button"
                        onClick={() => onSelectTeam(row.inscripcion_id)}
                        className="flex items-center gap-2 sm:gap-2.5 text-left group min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded-lg pr-1"
                        aria-label={`Ver perfil de ${row.equipo_nombre}`}
                      >
                        <TeamAvatar
                          nombre={row.equipo_nombre}
                          nombreCorto={row.equipo_nombre_corto}
                          colorPrimario={row.equipo_color}
                          escudoUrl={row.equipo_escudo_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 group-hover:text-orange-600 transition-colors hidden sm:inline">
                            {row.equipo_nombre}
                          </span>
                          <span className="font-semibold text-slate-900 group-hover:text-orange-600 transition-colors sm:hidden">
                            {row.equipo_nombre_corto}
                          </span>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-1.5 sm:px-2 text-right tabular-nums text-slate-600">
                      {row.pj}
                    </td>
                    <td className="py-3 px-1.5 sm:px-2 text-right tabular-nums text-slate-800 font-medium">
                      {row.pg}
                    </td>
                    <td className="py-3 px-1.5 sm:px-2 text-right tabular-nums text-slate-600">
                      {row.pp}
                    </td>
                    <td className="py-3 px-1.5 sm:px-2 text-right tabular-nums text-slate-600">
                      {row.pf}
                    </td>
                    <td className="py-3 px-1.5 sm:px-2 text-right tabular-nums text-slate-600">
                      {row.pc}
                    </td>
                    <td
                      className={`py-3 px-1.5 sm:px-2 text-right tabular-nums font-medium ${
                        row.dif > 0
                          ? 'text-emerald-700'
                          : row.dif < 0
                            ? 'text-red-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {row.dif > 0 ? `+${row.dif}` : row.dif}
                    </td>
                    <td className="py-3 pl-1.5 sm:pl-2 pr-3 sm:pr-4 text-right tabular-nums font-display text-lg sm:text-xl font-bold text-slate-950">
                      {row.pts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500 sm:hidden">
            Tocá un equipo para ver su plantel completo y próximos partidos.
          </div>
        </div>
      )}
    </section>
  );
};
