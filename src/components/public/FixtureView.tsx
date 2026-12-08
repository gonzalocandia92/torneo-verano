import React, { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { Equipo, InscripcionEquipo, Partido, Zona } from '../../domain/types';
import { isPlayoffFase } from '../../domain/playoffs';
import { MatchCard } from './MatchCard';

interface FixtureViewProps {
  partidos: Partido[];
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  zonas: Zona[];
  onSelectTeam: (inscripcionId: string) => void;
}

export const FixtureView: React.FC<FixtureViewProps> = ({
  partidos,
  inscripciones,
  equipos,
  zonas,
  onSelectTeam,
}) => {
  const [selectedFecha, setSelectedFecha] = useState<string>('all');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const zonaMap = useMemo(() => new Map(zonas.map((z) => [z.id, z])), [zonas]);

  const regularPartidos = useMemo(
    () => partidos.filter((p) => !isPlayoffFase(p.fase)),
    [partidos]
  );

  const fechas = useMemo(() => {
    const nums = Array.from(new Set(regularPartidos.map((p) => p.numero_fecha))).sort(
      (a, b) => a - b
    );
    return nums;
  }, [regularPartidos]);

  const approvedInscripciones = useMemo(() => {
    return inscripciones
      .filter((i) => i.estado === 'aprobado')
      .map((i) => ({
        inscripcion: i,
        equipo: equipoMap.get(i.equipo_id),
      }))
      .filter((x): x is { inscripcion: InscripcionEquipo; equipo: Equipo } => Boolean(x.equipo))
      .sort((a, b) => a.equipo.nombre.localeCompare(b.equipo.nombre, 'es'));
  }, [inscripciones, equipoMap]);

  const filteredPartidos = useMemo(() => {
    return regularPartidos
      .filter((p) => {
        if (selectedFecha !== 'all' && p.numero_fecha !== Number(selectedFecha)) {
          return false;
        }
        if (
          selectedTeamId !== 'all' &&
          p.local_id !== selectedTeamId &&
          p.visitante_id !== selectedTeamId
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.numero_fecha !== b.numero_fecha) return a.numero_fecha - b.numero_fecha;
        return a.fecha_hora.localeCompare(b.fecha_hora);
      });
  }, [regularPartidos, selectedFecha, selectedTeamId]);

  const groupedByFecha = useMemo(() => {
    const groups = new Map<number, Partido[]>();
    for (const m of filteredPartidos) {
      const list = groups.get(m.numero_fecha) ?? [];
      list.push(m);
      groups.set(m.numero_fecha, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredPartidos]);

  return (
    <section className="space-y-6" aria-label="Fixture y Resultados">
      {/* Interactive Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          role="group"
          aria-label="Filtrar por fecha"
        >
          <button
            type="button"
            onClick={() => setSelectedFecha('all')}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedFecha === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            Todas las fechas
          </button>
          {fechas.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setSelectedFecha(String(f))}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                selectedFecha === String(f)
                  ? 'bg-orange-600 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              Fecha {f}
            </button>
          ))}
        </div>

        <div className="sm:w-64 shrink-0">
          <label htmlFor="fixture-team-filter" className="sr-only">
            Filtrar por equipo
          </label>
          <select
            id="fixture-team-filter"
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-orange-600 focus:border-orange-600"
          >
            <option value="all">Todos los equipos</option>
            {approvedInscripciones.map(({ inscripcion, equipo }) => (
              <option key={inscripcion.id} value={inscripcion.id}>
                {equipo.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Matches List Grouped by Fecha */}
      {groupedByFecha.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <CalendarDays className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-800">
            No hay partidos para este filtro
          </h3>
          <p className="text-sm text-slate-500">
            Probá seleccionando otra fecha o limpiando el filtro de equipo.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByFecha.map(([fechaNum, matches]) => (
            <div key={fechaNum} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200 pb-2">
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  Fecha {fechaNum}
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {matches.length} {matches.length === 1 ? 'partido' : 'partidos'}
                  {matches[0]?.zona_id && zonaMap.get(matches[0].zona_id)
                    ? ` · ${zonaMap.get(matches[0].zona_id)?.nombre}`
                    : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {matches.map((partido) => (
                  <MatchCard
                    key={partido.id}
                    partido={partido}
                    inscripcionMap={inscripcionMap}
                    equipoMap={equipoMap}
                    onSelectTeam={onSelectTeam}
                    highlightInscripcionId={selectedTeamId === 'all' ? null : selectedTeamId}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
